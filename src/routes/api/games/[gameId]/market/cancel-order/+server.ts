import { gameAction } from '$lib/server/gameEndpoint';
import { marketService } from '$lib/server/services/marketService';

// POST /api/games/[gameId]/market/cancel-order - Cancel an open order ({ orderId }); no time
export const POST = gameAction('cancel the order', ({ gameId, userId, body }) => marketService.cancelOrder(gameId, userId, body.orderId));
