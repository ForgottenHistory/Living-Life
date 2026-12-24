import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/sample - Order a sample of a product from a supplier ({ productId, supplierId })
export const POST = gameAction('order that sample', async ({ gameId, userId, body }) => {
	if (typeof body.productId !== 'string') throw new GameActionError('productId is required', 400);
	if (typeof body.supplierId !== 'string') throw new GameActionError('supplierId is required', 400);
	return dropshipService.sample(gameId, userId, body.productId, body.supplierId);
});
