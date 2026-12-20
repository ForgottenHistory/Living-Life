import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/mines/start - A new Mines board ({ bet, mines })
export const POST = gameAction('start a board', ({ gameId, userId, body }) => casinoService.startMines(gameId, userId, body.bet, body.mines));
