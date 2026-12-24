import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/ticket - Answer a customer: their money back, or an excuse ({ ticketId, refund })
export const POST = gameAction('answer them', async ({ gameId, userId, body }) => {
	if (typeof body.ticketId !== 'number') throw new GameActionError('ticketId is required', 400);
	return dropshipService.answer(gameId, userId, body.ticketId, body.refund === true);
});
