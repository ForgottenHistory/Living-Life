import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { undertowService } from '$lib/server/services/undertowService';

// POST /api/games/[gameId]/computer/undertow/supplier - Pay for an introduction to a supplier for your shop ({ supplierId })
export const POST = gameAction('meet them', async ({ gameId, userId, body }) => {
	if (typeof body.supplierId !== 'string') throw new GameActionError('supplierId is required', 400);
	return undertowService.meetSupplier(gameId, userId, body.supplierId);
});
