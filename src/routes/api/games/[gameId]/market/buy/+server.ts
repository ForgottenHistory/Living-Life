import { gameAction } from '$lib/server/gameEndpoint';
import { marketService } from '$lib/server/services/marketService';

// POST /api/games/[gameId]/market/buy - Buy shares ({ ticker, shares }); no time
export const POST = gameAction('buy shares', ({ gameId, userId, body }) => marketService.buy(gameId, userId, body.ticker, body.shares));
