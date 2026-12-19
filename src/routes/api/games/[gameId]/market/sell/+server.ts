import { gameAction } from '$lib/server/gameEndpoint';
import { marketService } from '$lib/server/services/marketService';

// POST /api/games/[gameId]/market/sell - Sell shares ({ ticker, shares }); no time
export const POST = gameAction('sell shares', ({ gameId, userId, body }) => marketService.sell(gameId, userId, body.ticker, body.shares));
