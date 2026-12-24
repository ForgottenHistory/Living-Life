import { gameAction } from '$lib/server/gameEndpoint';
import { deliveryService } from '$lib/server/services/deliveryService';

// POST /api/games/[gameId]/delivery/wait - Wait at home until your order arrives
export const POST = gameAction('wait for your food', async ({ gameId, userId }) => deliveryService.wait(gameId, userId));
