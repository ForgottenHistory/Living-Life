import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/listing - Change a product that's up: its price, supplier, ad budget, or take it down ({ productId, price?, supplierId?, budget?, remove? })
export const POST = gameAction('change that', async ({ gameId, userId, body }) => {
	if (typeof body.productId !== 'string') throw new GameActionError('productId is required', 400);
	return dropshipService.change(gameId, userId, body.productId, body);
});
