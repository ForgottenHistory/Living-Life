import { gameAction } from '$lib/server/gameEndpoint';
import { deliveryService } from '$lib/server/services/deliveryService';

// POST /api/games/[gameId]/delivery/order - Order a meal to your home ({ mealId })
export const POST = gameAction('order food', async ({ gameId, userId, body }) =>
	deliveryService.order(gameId, userId, String(body.mealId ?? ''))
);
