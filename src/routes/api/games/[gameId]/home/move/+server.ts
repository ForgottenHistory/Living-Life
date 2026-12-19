import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { housingService } from '$lib/server/services/housingService';

// POST /api/games/[gameId]/home/move - Rent a home at the estate agent ({ homeId })
export const POST = gameAction('move', async ({ gameId, userId, body }) => {
	if (typeof body.homeId !== 'string') throw new GameActionError('homeId is required', 400);
	return housingService.moveIn(gameId, userId, body.homeId);
});
