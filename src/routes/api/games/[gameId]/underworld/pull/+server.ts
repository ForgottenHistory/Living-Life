import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/pull - Pull the heist (on the planned night, at the casino)
export const POST = gameAction('pull the heist', ({ gameId, userId }) => underworldService.pull(gameId, userId));
