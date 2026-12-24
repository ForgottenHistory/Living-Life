import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { undertowService } from '$lib/server/services/undertowService';

// POST /api/games/[gameId]/computer/undertow/buy - Buy a listing on the dark market ({ listingId })
export const POST = gameAction('buy that', async ({ gameId, userId, body }) => {
	if (typeof body.listingId !== 'string') throw new GameActionError('listingId is required', 400);
	return undertowService.buy(gameId, userId, body.listingId);
});
