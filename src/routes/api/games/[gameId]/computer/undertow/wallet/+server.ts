import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { undertowService } from '$lib/server/services/undertowService';

// POST /api/games/[gameId]/computer/undertow/wallet - Cash into VEIL ({ amount }), or out through a wash ({ amount, washId })
export const POST = gameAction('move the money', async ({ gameId, userId, body }) => {
	if (typeof body.amount !== 'number') throw new GameActionError('amount is required', 400);
	return typeof body.washId === 'string' ? undertowService.wash(gameId, userId, body.washId, body.amount) : undertowService.deposit(gameId, userId, body.amount);
});
