import { gameAction } from '$lib/server/gameEndpoint';
import { memecoinService } from '$lib/server/services/memecoinService';

// POST /api/games/[gameId]/hopium/buy - Ape into a meme coin ({ coinId, amount } in dollars); no time
export const POST = gameAction('buy the coin', ({ gameId, userId, body }) => memecoinService.buy(gameId, userId, body.coinId, body.amount));
