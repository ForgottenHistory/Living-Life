import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { dropshipService } from '$lib/server/services/dropshipService';

// POST /api/games/[gameId]/computer/shop/open - Open your online shop, at your computer ({ name })
export const POST = gameAction('open the shop', async ({ gameId, userId, body }) => {
	if (typeof body.name !== 'string') throw new GameActionError('name is required', 400);
	return dropshipService.open(gameId, userId, body.name);
});
