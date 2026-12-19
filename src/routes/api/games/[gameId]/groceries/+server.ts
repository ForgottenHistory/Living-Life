import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/groceries - Buy groceries at the market ({ count })
export const POST = gameAction('buy groceries', async ({ gameId, userId, body }) => {
	if (typeof body.count !== 'number') throw new GameActionError('count is required', 400);
	return trainingService.buyGroceries(gameId, userId, body.count);
});
