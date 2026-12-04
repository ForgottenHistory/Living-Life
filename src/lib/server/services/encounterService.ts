import { db } from '../db';
import { characters, games } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { memoryService } from './memoryService';
import { getLocation } from '$lib/game/city';

/**
 * Chance that arriving somewhere public, waiting there, or finishing a shift
 * there turns up someone. Tuned by feel; one place to change it.
 */
export const ENCOUNTER_CHANCE = 0.33;

/** Of those encounters, the share where they come over to you rather than you to them. */
export const CHARACTER_APPROACH_CHANCE = 0.5;

export type EncounterApproach = 'player' | 'character';

/** The encounter columns, all cleared: what every clock-moving action that doesn't roll sets. */
export const NO_ENCOUNTER = {
	encounterCharacterId: null,
	encounterApproach: null,
	encounterConversationId: null
} as const;

export interface Encounter {
	characterId: number;
	name: string;
	image: string | null;
	/** 'player': you spot them. 'character': they come over to you. */
	approach: EncounterApproach;
}

/**
 * Random encounters: people you run into in public places. Always optional —
 * an encounter is shown, never forced; ignoring one costs nothing.
 *
 * An encounter belongs to a moment. Every action that moves the clock clears
 * the old one (they've moved on); arriving, waiting and working then roll for a
 * new one. It's stored on the game so a page reload can't re-roll it.
 */
class EncounterService {
	/**
	 * Roll for an encounter at a location: the encounter columns to set, either
	 * someone (and who made the move) or nobody. Never rolls at private places,
	 * and needs someone in the library.
	 */
	async roll(userId: number, locationId: string) {
		if (!getLocation(locationId).isPublic) return NO_ENCOUNTER;
		if (Math.random() >= ENCOUNTER_CHANCE) return NO_ENCOUNTER;

		const pool = await db
			.select({ id: characters.id })
			.from(characters)
			.where(eq(characters.userId, userId));
		if (pool.length === 0) return NO_ENCOUNTER;

		const approach: EncounterApproach = Math.random() < CHARACTER_APPROACH_CHANCE ? 'character' : 'player';
		return {
			encounterCharacterId: pool[Math.floor(Math.random() * pool.length)].id,
			encounterApproach: approach,
			encounterConversationId: null
		};
	}

	/** Who you've run into right now, if anyone. */
	async getCurrent(
		encounterCharacterId: number | null,
		userId: number,
		approach: EncounterApproach | null = 'player'
	): Promise<Encounter | null> {
		if (encounterCharacterId === null) return null;
		const [character] = await db
			.select({
				id: characters.id,
				name: characters.name,
				imageData: characters.imageData,
				thumbnailData: characters.thumbnailData
			})
			.from(characters)
			.where(and(eq(characters.id, encounterCharacterId), eq(characters.userId, userId)))
			.limit(1);
		if (!character) return null;
		return {
			characterId: character.id,
			name: character.name,
			image: character.imageData || character.thumbnailData,
			approach: approach ?? 'player'
		};
	}

	/** Walk on by. Takes no time. */
	async dismiss(gameId: number, userId: number) {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game) return null;
		if (game.encounterCharacterId === null) {
			throw new GameActionError("There's nobody here to ignore", 400);
		}

		const [updated] = await db
			.update(games)
			.set({ ...NO_ENCOUNTER, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return updated;
	}
}

export const encounterService = new EncounterService();
