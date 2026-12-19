import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/blackjack/deal - Deal a hand ({ bet })
export const POST = gameAction('deal', ({ gameId, userId, body }) => casinoService.deal(gameId, userId, body.bet));
