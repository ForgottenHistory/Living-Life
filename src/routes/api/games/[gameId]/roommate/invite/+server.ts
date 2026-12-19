import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { homeLifeService } from '$lib/server/services/homeLifeService';

// POST /api/games/[gameId]/roommate/invite - Ask someone in your phone to move in ({ characterId })
export const POST = gameAction('invite a roommate', async ({ gameId, userId, body }) => {
	if (typeof body.characterId !== 'number') throw new GameActionError('characterId is required', 400);
	return homeLifeService.invite(gameId, userId, body.characterId);
});
