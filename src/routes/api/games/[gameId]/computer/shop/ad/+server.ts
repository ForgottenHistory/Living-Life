import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/ad - Make an ad for a product, at your computer ({ productId, audience, angle, budget })
export const POST = gameAction('make that ad', async ({ gameId, userId, body }) => {
	if (typeof body.productId !== 'string') throw new GameActionError('productId is required', 400);
	if (typeof body.audience !== 'string') throw new GameActionError('audience is required', 400);
	if (typeof body.angle !== 'string') throw new GameActionError('angle is required', 400);
	if (typeof body.budget !== 'number') throw new GameActionError('budget is required', 400);
	return dropshipService.makeAd(gameId, userId, body.productId, body.audience, body.angle, body.budget);
});
