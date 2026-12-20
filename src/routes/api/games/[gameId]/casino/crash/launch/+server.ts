import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/crash/launch - Launch the rocket ({ bet, auto? })
export const POST = gameAction('launch', ({ gameId, userId, body }) => casinoService.launchRocket(gameId, userId, body.bet, body.auto ?? null));
