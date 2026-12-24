import { db } from '../db';
import { characterDrama, characterTies, characters, contacts, coworkers, dramaState, socialFollows } from '../db/schema';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import type { CharacterTie, Game } from '../db/schema';
import { lifeService, registerCatchUp } from './lifeService';
import { socialService } from './socialService';
import { tieService } from './tieService';
import { postingPlaces } from '$lib/game/apps';
import { MINUTES_PER_DAY, addMinutes } from '$lib/game/clock';
import { absoluteMinutes } from '$lib/game/people';
import { daysToMinutes } from '$lib/game/twists';
import {
	DRAMA_BACKLOG_DAYS,
	DRAMA_CONTINUE_CHANCE,
	DRAMA_GAP_DAYS,
	DRAMA_KNOWN_WEIGHT,
	DRAMA_POST_CHANCE,
	DRAMA_TALK_DAYS,
	clampTie,
	pickIncident,
	tieLevel,
	wakingHours
} from '$lib/game/drama';

/** One of `items`, each as likely as its weight. */
function pickWeighted<T>(items: readonly T[], weight: (item: T) => number): T {
	let at = Math.random() * items.reduce((sum, i) => sum + weight(i), 0);
	for (const item of items) {
		at -= weight(item);
		if (at < 0) return item;
	}
	return items[items.length - 1];
}

/**
 * What characters do among themselves ($lib/game/drama.ts): the `drama`
 * catch-up has something happen between two of them every so often, which moves
 * how they stand with each other and often ends up on Lens (`socialService.
 * postDrama`). None of it needs you; `tieService` is how the rest of the game
 * reads it.
 */
class DramaService {
	async catchUp(game: Game, userId: number): Promise<void> {
		const now = absoluteMinutes(game);
		let [state] = await db.select().from(dramaState).where(eq(dramaState.gameId, game.id)).limit(1);
		if (!state) {
			// The city was already going about its business before anyone looked
			const nextAt = wakingHours(Math.max(0, now - DRAMA_BACKLOG_DAYS * MINUTES_PER_DAY));
			[state] = await db.insert(dramaState).values({ gameId: game.id, nextAt }).onConflictDoNothing().returning();
			if (!state) return;
		}
		let at = state.nextAt;
		while (at <= now) {
			const next = wakingHours(at + daysToMinutes(DRAMA_GAP_DAYS, Math.random()));
			// Moved first, compare-and-set, so two catch-ups at once can't both run it
			const moved = await db
				.update(dramaState)
				.set({ nextAt: next })
				.where(and(eq(dramaState.gameId, game.id), eq(dramaState.nextAt, at)))
				.returning({ gameId: dramaState.gameId });
			if (moved.length === 0) return;
			await this.happen(game, userId, addMinutes(1, 0, 0, at));
			at = next;
		}
	}

	/** Something happens between two characters at `at`. */
	private async happen(game: Game, userId: number, at: { day: number; hour: number; minute: number }): Promise<void> {
		const places = postingPlaces(at.hour);
		const cast = await this.cast(game, userId, at.day);
		if (!cast || places.length === 0) return;
		const { characterId, otherId, known } = cast;
		const before = cast.tie?.score ?? 0;

		const had = await db
			.select({ incidentId: characterDrama.incidentId })
			.from(characterDrama)
			.where(eq(characterDrama.gameId, game.id))
			.orderBy(asc(characterDrama.id));
		const incident = pickIncident(before, had.map((h) => h.incidentId));
		const score = clampTie(before + incident.change);
		await db
			.insert(characterTies)
			.values({ gameId: game.id, firstId: Math.min(characterId, otherId), secondId: Math.max(characterId, otherId), score })
			.onConflictDoUpdate({ target: [characterTies.gameId, characterTies.firstId, characterTies.secondId], set: { score } });
		const [row] = await db
			.insert(characterDrama)
			.values({
				gameId: game.id,
				incidentId: incident.id,
				characterId,
				otherId,
				locationId: places[Math.floor(Math.random() * places.length)].id,
				...at
			})
			.returning();
		const [item] = await tieService.items([row]);

		// People you know becoming friends or falling out reaches you
		const level = tieLevel(score);
		if (level.id !== tieLevel(before).id && (known.has(characterId) || known.has(otherId))) {
			await lifeService.log(game, 'drama', `Word is ${item.name} and ${item.otherName} ${level.news}. ${item.text}`, 'neutral', at);
		}
		if (Math.random() < DRAMA_POST_CHANCE) await socialService.postDrama(game, userId, item);
	}

	/**
	 * Who it happens between: often two who already have history, and more
	 * likely people you know. Two who are still being talked about sit it out,
	 * and anyone in the talk is less likely, so the same few don't fill the feed.
	 * Null without two characters to go around.
	 */
	private async cast(
		game: Game,
		userId: number,
		day: number
	): Promise<{ characterId: number; otherId: number; tie: CharacterTie | null; known: Set<number> } | null> {
		const people = (await db.select({ id: characters.id }).from(characters).where(eq(characters.userId, userId)))
			.map((c) => c.id)
			// Someone who's with you right now isn't across town arguing
			.filter((id) => id !== game.encounterCharacterId);
		if (people.length < 2) return null;
		const known = new Set<number>();
		for (const c of await db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id))) known.add(c.id);
		for (const c of await db
			.select({ id: coworkers.characterId })
			.from(coworkers)
			.where(and(eq(coworkers.gameId, game.id), isNull(coworkers.leftDay))))
			known.add(c.id);
		for (const f of await db
			.select({ id: socialFollows.characterId })
			.from(socialFollows)
			.where(and(eq(socialFollows.gameId, game.id), eq(socialFollows.youFollow, true))))
			known.add(f.id);

		const talk = await db
			.select({ characterId: characterDrama.characterId, otherId: characterDrama.otherId })
			.from(characterDrama)
			.where(and(eq(characterDrama.gameId, game.id), gt(characterDrama.day, day - DRAMA_TALK_DAYS)));
		const resting = (a: number, b: number) =>
			talk.some((t) => (t.characterId === a && t.otherId === b) || (t.characterId === b && t.otherId === a));
		const weight = (id: number) =>
			(known.has(id) ? DRAMA_KNOWN_WEIGHT : 1) / (1 + talk.filter((t) => t.characterId === id || t.otherId === id).length);

		const ties = (await db.select().from(characterTies).where(eq(characterTies.gameId, game.id))).filter(
			(t) => people.includes(t.firstId) && people.includes(t.secondId)
		);
		const rested = ties.filter((t) => !resting(t.firstId, t.secondId));
		if (rested.length > 0 && Math.random() < DRAMA_CONTINUE_CHANCE) {
			const tie = pickWeighted(rested, (t) => weight(t.firstId) * weight(t.secondId));
			const [characterId, otherId] = Math.random() < 0.5 ? [tie.firstId, tie.secondId] : [tie.secondId, tie.firstId];
			return { characterId, otherId, tie, known };
		}
		const partners = (id: number) => people.filter((other) => other !== id && !resting(id, other));
		const free = people.filter((id) => partners(id).length > 0);
		if (free.length === 0) return null;
		const characterId = pickWeighted(free, weight);
		const otherId = pickWeighted(partners(characterId), weight);
		const tie = ties.find((t) => t.firstId === Math.min(characterId, otherId) && t.secondId === Math.max(characterId, otherId)) ?? null;
		return { characterId, otherId, tie, known };
	}
}

export const dramaService = new DramaService();

registerCatchUp('drama', (game, userId) => dramaService.catchUp(game, userId));
