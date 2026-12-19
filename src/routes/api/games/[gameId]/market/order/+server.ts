import { gameAction } from '$lib/server/gameEndpoint';
import { marketService } from '$lib/server/services/marketService';

// POST /api/games/[gameId]/market/order - Place a limit or stop order ({ ticker, side, kind, shares, price }); no time
export const POST = gameAction('place the order', ({ gameId, userId, body }) => marketService.placeOrder(gameId, userId, body));
