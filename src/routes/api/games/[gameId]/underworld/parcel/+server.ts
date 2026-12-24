import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { undertowService } from '$lib/server/services/undertowService';

// POST /api/games/[gameId]/underworld/parcel - Pick up a parcel from Undertow where it was left ({ orderId })
export const POST = gameAction('pick it up', async ({ gameId, userId, body }) => {
	if (typeof body.orderId !== 'number') throw new GameActionError('orderId is required', 400);
	return undertowService.pickUp(gameId, userId, body.orderId);
});
