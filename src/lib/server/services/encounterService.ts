import { db } from '../db';
import { characters, conversations, games, users } from '../db/schema';
import type { Game } from '../db/schema';
import { and, eq, lt } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { memoryService } from './memoryService';
import { getLocation } from '$lib/game/city';
import { getMeal } from '$lib/game/meals';
import { getJob } from '$lib/game/jobs';

/**
 * Chance that arriving somewhere public, waiting there, or finishing a shift
 * there turns up someone. Tuned by feel; one place to change it.
 */
export const ENCOUNTER_CHANCE = 0.33;

/** Of those encounters, the share where they come over to you rather than you to them. */
export const CHARACTER_APPROACH_CHANCE = 0.5;

/**
 * Who made the move: you spotted them ('player'), they came over ('character'),
 * you called them over and they came to meet you ('called'), or they stayed the
 * night at your place ('stayed').
 */
export type EncounterApproach = 'player' | 'character' | 'called' | 'stayed';

/**
 * What you were doing when the encounter rolled, stored with it
 * (`games.encounterActivity`) so the scenario can say it: the narrator, the
 * character and the World panel all read it. Meals and jobs carry their id, so
 * renaming one doesn't strand the stored text.
 */
export type EncounterActivity = 'arrived' | 'waited' | `ate:${string}` | `worked:${string}`;

/** The scenario's line for an activity, or null for none (encounters from before it was recorded). */
export function activityLine(activity: string | null, userName: string): string | null {
	if (!activity) return null;
	const [kind, id] = activity.split(':');
	switch (kind) {
		case 'arrived':
			return `${userName} has just arrived here.`;
		case 'waited':
			return `${userName} has been here a while, passing the time.`;
		case 'ate': {
			const meal = id ? getMeal(id) : null;
			return `${userName} has just finished eating here${meal ? ` (${meal.name.toLowerCase()})` : ''}.`;
		}
		case 'worked': {
			const job = id ? getJob(id) : null;
			return job
				? `${userName} has just finished a shift here as ${/^[aeiou]/i.test(job.title) ? 'an' : 'a'} ${job.title.toLowerCase()}.`
				: `${userName} has just finished a shift here.`;
		}
		default:
			return null;
	}
}

/** The encounter columns, all cleared: what every clock-moving action that doesn't roll sets. */
export const NO_ENCOUNTER = {
	encounterCharacterId: null,
	encounterApproach: null,
	encounterActivity: null,
	encounterConversationId: null
} as const;

export interface Encounter {
	characterId: number;
	/**
	 * Null while they're a stranger: with `users.anonymousStrangers` on, you don't
	 * know someone's name or face until you've engaged them once in this life.
	 * Neither is sent to the page then, so they can't be read out of the page data.
	 */
	name: string | null;
	/** Null with no portrait, and while they're a stranger. */
	image: string | null;
	/** 'player': you spot them. 'character': they come over to you. 'called': you asked them over. 'stayed': they spent the night. */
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
	 * and needs someone in the library. `activity` is what you were doing.
	 */
	async roll(userId: number, locationId: string, activity: EncounterActivity) {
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
			encounterActivity: activity,
			encounterConversationId: null
		};
	}

	/** Who you've run into right now, if anyone. */
	async getCurrent(game: Game, userId: number): Promise<Encounter | null> {
		const encounterCharacterId = game.encounterCharacterId;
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
		// A stranger is shown as nobody in particular: no name and no picture
		const stranger = await this.isStranger(game, userId, character.id);
		return {
			characterId: character.id,
			name: stranger ? null : character.name,
			image: stranger ? null : character.imageData || character.thumbnailData,
			approach: game.encounterApproach ?? 'player'
		};
	}

	/**
	 * Whether you've yet to meet them in this life — only when the player has
	 * anonymous strangers on. Meeting means engaging: any encounter conversation
	 * with them in this game, so a new life starts with everyone a stranger again.
	 */
	async isStranger(game: Game, userId: number, characterId: number): Promise<boolean> {
		const [user] = await db
			.select({ anonymous: users.anonymousStrangers })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		if (!user?.anonymous) return false;

		return !(await this.hasMet(game.id, characterId));
	}

	/**
	 * Whether you've engaged them before in this life: any encounter conversation
	 * with them in this game. Pass `beforeConversationId` to ask about the time
	 * before that encounter, so the current one doesn't count as having met.
	 */
	async hasMet(gameId: number, characterId: number, beforeConversationId?: number): Promise<boolean> {
		const [met] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					beforeConversationId !== undefined ? lt(conversations.id, beforeConversationId) : undefined
				)
			)
			.limit(1);
		return !!met;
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
