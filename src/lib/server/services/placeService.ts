import { db } from '../db';
import { characterPlaces, characters } from '../db/schema';
import type { CharacterPlace, Game } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import { registerPlaces, type Location } from '$lib/game/city';
import { contentLlmService } from './contentLlmService';
import { GameActionError } from './gameActionError';

/** A character's own place as a location: `place:<row id>`, private, always "open", no art. */
export function placeLocation(row: CharacterPlace): Location {
	return {
		id: `place:${row.id}`,
		name: row.name,
		description: row.description,
		atPhase: JSON.parse(row.atPhase),
		hours: null,
		isPublic: false,
		kind: 'home',
		ownerCharacterId: row.characterId
	};
}

/**
 * Characters' own places: where they live in this life's city, generated from
 * their card the first time you plan to meet them there (Content LLM,
 * `content_character_place.txt`), then kept for the life. Text only.
 *
 * Locations are looked up synchronously everywhere (getLocation), so every
 * place is registered in city.ts' registry: all of them once at server start,
 * and each new one as it's made. The client registers the active life's from
 * the root layout.
 */
class PlaceService {
	private loaded: Promise<void> | null = null;
	/** Places being written right now, so two plans at once don't make two */
	private inFlight = new Map<string, Promise<Location>>();

	/** Register every place there is. Once; later calls wait for the first. */
	loadAll(): Promise<void> {
		this.loaded ??= db
			.select()
			.from(characterPlaces)
			.then((rows) => registerPlaces(rows.map(placeLocation)));
		return this.loaded;
	}

	/** The active life's places, for the client's registry. */
	async forGame(gameId: number): Promise<Location[]> {
		const rows = await db.select().from(characterPlaces).where(eq(characterPlaces.gameId, gameId));
		return rows.map(placeLocation);
	}

	async get(gameId: number, characterId: number): Promise<Location | null> {
		const [row] = await db
			.select()
			.from(characterPlaces)
			.where(and(eq(characterPlaces.gameId, gameId), eq(characterPlaces.characterId, characterId)))
			.limit(1);
		return row ? placeLocation(row) : null;
	}

	/**
	 * Their place in this life, written now if it doesn't exist yet (that takes
	 * a Content LLM call). A failure is a 502 naming why; nothing is stored.
	 */
	async ensure(game: Game, userId: number, characterId: number): Promise<Location> {
		const existing = await this.get(game.id, characterId);
		if (existing) return existing;
		const key = `${game.id}:${characterId}`;
		const pending = this.inFlight.get(key);
		if (pending) return pending;
		const making = this.make(game, userId, characterId).finally(() => this.inFlight.delete(key));
		this.inFlight.set(key, making);
		return making;
	}

	private async make(game: Game, userId: number, characterId: number): Promise<Location> {
		const [character] = await db
			.select({ name: characters.name, description: characters.description, cardData: characters.cardData })
			.from(characters)
			.where(and(eq(characters.id, characterId), eq(characters.userId, userId)))
			.limit(1);
		if (!character) throw new GameActionError('No such character', 404);
		let cardDescription = '';
		try {
			const parsed = JSON.parse(character.cardData);
			const card = parsed.data ?? parsed;
			if (typeof card.description === 'string') cardDescription = card.description;
		} catch {
			// The description column is enough
		}

		let written;
		try {
			written = await contentLlmService.generatePlace({
				userId,
				characterName: character.name,
				description: character.description || cardDescription,
				cityName: game.cityName
			});
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`Couldn't imagine ${character.name}'s place: ${reason}`, 502);
		}

		const [row] = await db
			.insert(characterPlaces)
			.values({
				gameId: game.id,
				characterId,
				name: written.name,
				description: written.description,
				atPhase: JSON.stringify(written.atPhase)
			})
			.returning();
		const place = placeLocation(row);
		registerPlaces([place]);
		return place;
	}
}

export const placeService = new PlaceService();
