import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/mines/cashout - Take the winnings so far
export const POST = gameAction('cash out', ({ gameId, userId }) => casinoService.cashMines(gameId, userId));
