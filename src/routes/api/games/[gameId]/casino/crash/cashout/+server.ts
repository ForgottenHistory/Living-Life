import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/crash/cashout - Cash out the rocket now
export const POST = gameAction('cash out', ({ gameId, userId }) => casinoService.cashRocket(gameId, userId));
