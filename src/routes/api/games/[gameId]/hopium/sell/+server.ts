import { gameAction } from '$lib/server/gameEndpoint';
import { memecoinService } from '$lib/server/services/memecoinService';

// POST /api/games/[gameId]/hopium/sell - Sell part of a bag ({ coinId, percent } 1-100); no time
export const POST = gameAction('sell the coin', ({ gameId, userId, body }) => memecoinService.sell(gameId, userId, body.coinId, body.percent));
