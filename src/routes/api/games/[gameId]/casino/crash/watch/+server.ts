import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/crash/watch - Wait for the rocket to blow up or auto cash out
export const POST = gameAction('watch', ({ gameId, userId }) => casinoService.watchRocket(gameId, userId));
