import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/buy - Buy a computer at the electronics store ({ computerId })
export const POST = gameAction('buy a computer', async ({ gameId, userId, body }) => {
	if (typeof body.computerId !== 'string') throw new GameActionError('computerId is required', 400);
	return computerService.buy(gameId, userId, body.computerId);
});
