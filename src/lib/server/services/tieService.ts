import { db } from '../db';
import { characterDrama, characterTies, characters } from '../db/schema';
import { and, asc, desc, eq, gt, inArray, or } from 'drizzle-orm';
import type { CharacterDrama, CharacterTie, Game } from '../db/schema';
import { getLocation, isOpenAt } from '$lib/game/city';
import { phaseAt } from '$lib/game/clock';
import { seeded } from '$lib/game/news';
import {
	DRAMA_TALK_DAYS,
	OVERHEARD_CHANCE,
	OVERHEARD_LEADS,
	fillIncident,
	getIncident,
	isHostile,
	tieLevel,
	type DramaItem,
	type TieLevel
} from '$lib/game/drama';

/** How a character stands with someone else. */
export interface Tie {
	characterId: number;
	name: string;
	level: TieLevel;
}

/** Two characters, whichever way round. */
export const pairKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;

/**
 * The read side of what goes on between characters ($lib/game/drama.ts), for
 * Lens, the phone, the city page and the scenarios. Only db, schema and pure
 * game modules, so peopleService and socialService can import it without a
 * cycle; dramaService makes things happen.
 */
class TieService {
	/** Every tie in a life that amounts to something (friends or rivals), by character. */
	async all(gameId: number): Promise<Map<number, Tie[]>> {
		return this.named(await db.select().from(characterTies).where(eq(characterTies.gameId, gameId)));
	}

	/** One character's friends and rivals. */
	async of(gameId: number, characterId: number): Promise<Tie[]> {
		const rows = await db
			.select()
			.from(characterTies)
			.where(and(eq(characterTies.gameId, gameId), or(eq(characterTies.firstId, characterId), eq(characterTies.secondId, characterId))));
		return (await this.named(rows)).get(characterId) ?? [];
	}

	private async named(rows: CharacterTie[]): Promise<Map<number, Tie[]>> {
		const strong = rows.filter((r) => tieLevel(r.score).id !== 'none').sort((a, b) => Math.abs(b.score) - Math.abs(a.score));
		const names = await this.names(strong.flatMap((r) => [r.firstId, r.secondId]));
		const byCharacter = new Map<number, Tie[]>();
		for (const row of strong) {
			for (const [who, other] of [
				[row.firstId, row.secondId],
				[row.secondId, row.firstId]
			]) {
				const list = byCharacter.get(who) ?? [];
				list.push({ characterId: other, name: names.get(other) ?? 'Someone', level: tieLevel(row.score) });
				byCharacter.set(who, list);
			}
		}
		return byCharacter;
	}

	/** The last thing that happened between each two characters in a life, by `pairKey`. */
	async latest(gameId: number): Promise<Map<string, string>> {
		const rows = await db.select().from(characterDrama).where(eq(characterDrama.gameId, gameId)).orderBy(asc(characterDrama.id));
		return new Map((await this.items(rows)).map((i) => [pairKey(i.characterId, i.otherId), i.text]));
	}

	private async names(ids: number[]): Promise<Map<number, string>> {
		if (ids.length === 0) return new Map();
		const rows = await db
			.select({ id: characters.id, name: characters.name })
			.from(characters)
			.where(inArray(characters.id, [...new Set(ids)]));
		return new Map(rows.map((r) => [r.id, r.name]));
	}

	/** What people are talking about: the last DRAMA_TALK_DAYS, newest first. */
	async talk(game: Pick<Game, 'id' | 'day'>): Promise<DramaItem[]> {
		return this.items(
			await db
				.select()
				.from(characterDrama)
				.where(and(eq(characterDrama.gameId, game.id), gt(characterDrama.day, game.day - DRAMA_TALK_DAYS)))
				.orderBy(desc(characterDrama.id))
		);
	}

	/** The incidents some Lens posts are about, by post. */
	async byPost(postIds: number[]): Promise<Map<number, DramaItem>> {
		if (postIds.length === 0) return new Map();
		const items = await this.items(await db.select().from(characterDrama).where(inArray(characterDrama.postId, postIds)));
		return new Map(items.map((i) => [i.postId!, i]));
	}

	/** Rows as told, leaving out incidents no longer in the game. */
	async items(rows: CharacterDrama[]): Promise<DramaItem[]> {
		const names = await this.names(rows.flatMap((r) => [r.characterId, r.otherId]));
		return rows.flatMap((row) => {
			const incident = getIncident(row.incidentId);
			if (!incident) return [];
			const name = names.get(row.characterId) ?? 'Someone';
			const otherName = names.get(row.otherId) ?? 'Someone';
			return [
				{
					id: row.id,
					characterId: row.characterId,
					otherId: row.otherId,
					name,
					otherName,
					tone: incident.tone,
					text: fillIncident(incident.text, { a: name, b: otherName, place: getLocation(row.locationId).name }),
					locationId: row.locationId,
					postId: row.postId,
					day: row.day,
					hour: row.hour,
					minute: row.minute
				}
			];
		});
	}

	/**
	 * Talk you overhear where you are, or null: at an open public place, the
	 * same for that part of the day (seeded). What happened right there comes first.
	 */
	async overheard(game: Game): Promise<string | null> {
		const place = getLocation(game.locationId);
		if (!place.isPublic || !isOpenAt(place, game.hour)) return null;
		const rand = seeded('overheard', game.id, game.day, place.id, phaseAt(game.hour).id);
		if (rand() >= OVERHEARD_CHANCE) return null;
		// Not about whoever is standing next to you
		const talk = (await this.talk(game)).filter((t) => t.characterId !== game.encounterCharacterId && t.otherId !== game.encounterCharacterId);
		const local = talk.filter((t) => t.locationId === place.id);
		const pool = local.length > 0 ? local : talk;
		if (pool.length === 0) return null;
		const lead = OVERHEARD_LEADS[Math.floor(rand() * OVERHEARD_LEADS.length)];
		return `${lead} ${pool[Math.floor(rand() * pool.length)].text}`;
	}

	/** The scenario's lines on a character's friends and rivals, and the last thing that happened with each. */
	async lines(game: Pick<Game, 'id'>, character: { id: number; name: string }): Promise<string[]> {
		const ties = await this.of(game.id, character.id);
		if (ties.length === 0) return [];
		const latest = new Map<number, string>();
		const rows = await db
			.select()
			.from(characterDrama)
			.where(and(eq(characterDrama.gameId, game.id), or(eq(characterDrama.characterId, character.id), eq(characterDrama.otherId, character.id))))
			.orderBy(asc(characterDrama.id));
		for (const item of await this.items(rows)) latest.set(item.characterId === character.id ? item.otherId : item.characterId, item.text);
		return [
			`People ${character.name} knows around the city (comes up when it fits, not in every conversation):`,
			...ties.map((t) => {
				const last = latest.get(t.characterId);
				const how = isHostile(t.level.id) ? `${character.name} can't stand them` : `${character.name} likes them`;
				return `- ${t.name}: ${t.level.label.toLowerCase()}, ${how}.${last ? ` The latest: ${last}` : ''}`;
			})
		];
	}
}

export const tieService = new TieService();
