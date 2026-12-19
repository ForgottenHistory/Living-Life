import { db } from '../db';
import { rivals } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game, Rival } from '../db/schema';
import { getLocation } from '$lib/game/city';
import { getCareer } from '$lib/game/jobs';
import { RIVAL_SHOW_CHANCE } from '$lib/game/underworld';

/**
 * The read side of your rival, for the encounter roll and the scenarios
 * (peopleService calls both). Only db, schema and pure game modules, so
 * peopleService can import it without a cycle; the catch-up that picks,
 * jabs and resolves the rival lives in underworldService.
 */
class RivalService {
	async get(gameId: number): Promise<Rival | null> {
		const [row] = await db.select().from(rivals).where(eq(rivals.gameId, gameId)).limit(1);
		return row ?? null;
	}

	/** Your rival turning up where you are, more often than chance: their id, or null. */
	async here(gameId: number): Promise<number | null> {
		const rival = await this.get(gameId);
		if (!rival || rival.resolvedDay !== null) return null;
		return Math.random() < RIVAL_SHOW_CHANCE ? rival.characterId : null;
	}

	/** The scenario's line about the friction between you, if they're your rival. */
	async lines(game: Pick<Game, 'id'>, character: { id: number; name: string }, userName: string): Promise<string[]> {
		const rival = await this.get(game.id);
		if (!rival || rival.characterId !== character.id) return [];
		const char = character.name;
		if (rival.resolvedDay !== null) {
			return [`${char} and ${userName} were rivals until ${userName} ${rival.resolvedHow ?? 'came out on top'}; ${char} is still sore about it.`];
		}
		if (rival.kind === 'promotion') {
			const career = getCareer(rival.jobId);
			const place = career ? getLocation(career.locationId).name : 'work';
			return [
				`${char} and ${userName} can't stand each other: they're both going for the next promotion at ${place}, and ${char} never misses a chance to make ${userName} look bad.`
			];
		}
		return [`${char} and ${userName} can't stand each other: ${char} has been badmouthing ${userName} around town, and both of them know it.`];
	}
}

export const rivalService = new RivalService();
