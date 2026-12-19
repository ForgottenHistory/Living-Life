import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/blackjack/hit
export const POST = gameAction('hit', ({ gameId, userId }) => casinoService.hit(gameId, userId));
