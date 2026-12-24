import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/list - Put a product up, at your computer ({ productId, supplierId, price })
export const POST = gameAction('put that up', async ({ gameId, userId, body }) => {
	if (typeof body.productId !== 'string') throw new GameActionError('productId is required', 400);
	if (typeof body.supplierId !== 'string') throw new GameActionError('supplierId is required', 400);
	if (typeof body.price !== 'number') throw new GameActionError('price is required', 400);
	return dropshipService.list(gameId, userId, body.productId, body.supplierId, body.price);
});
