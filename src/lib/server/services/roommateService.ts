import { db } from '../db';
import { games } from '../db/schema';
import { eq } from 'drizzle-orm';
import { ROOMMATE_HOME_CHANCE } from '$lib/game/homeLife';

/**
 * The one exception to "nobody turns up at home": your roommate is often in
 * (homeLife.ts). Kept apart from homeLifeService so `encounterService.roll`
 * can ask without pulling in the game services.
 */
export const roommateService = {
	/**
	 * Your roommate as the encounter, if you're at home and they're in
	 * (ROOMMATE_HOME_CHANCE): the encounter columns, approach 50/50, else null.
	 */
	async atHome(gameId: number, locationId: string, activity: string, characterApproachChance: number) {
		const [game] = await db
			.select({ homeId: games.homeId, roommate: games.roommateCharacterId })
			.from(games)
			.where(eq(games.id, gameId))
			.limit(1);
		if (!game?.roommate || !game.homeId || game.homeId !== locationId) return null;
		if (Math.random() >= ROOMMATE_HOME_CHANCE) return null;
		return {
			encounterCharacterId: game.roommate,
			encounterApproach: (Math.random() < characterApproachChance ? 'character' : 'player') as 'character' | 'player',
			encounterActivity: activity,
			encounterConversationId: null
		};
	}
};
