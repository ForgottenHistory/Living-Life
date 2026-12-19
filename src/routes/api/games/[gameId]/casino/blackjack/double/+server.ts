import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/blackjack/double
export const POST = gameAction('double', ({ gameId, userId }) => casinoService.double(gameId, userId));
