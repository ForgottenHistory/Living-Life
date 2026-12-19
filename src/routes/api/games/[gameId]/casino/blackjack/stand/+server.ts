import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/blackjack/stand
export const POST = gameAction('stand', ({ gameId, userId }) => casinoService.stand(gameId, userId));
