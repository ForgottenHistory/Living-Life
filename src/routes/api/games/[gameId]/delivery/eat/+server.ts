import { gameAction } from '$lib/server/gameEndpoint';
import { deliveryService } from '$lib/server/services/deliveryService';

// POST /api/games/[gameId]/delivery/eat - Eat what was delivered, at home
export const POST = gameAction('eat', async ({ gameId, userId }) => deliveryService.eat(gameId, userId));
