import { gameAction } from '$lib/server/gameEndpoint';
import { fightService } from '$lib/server/services/fightService';

// POST /api/games/[gameId]/fight/quit - Throw in the towel
export const POST = gameAction('throw in the towel', ({ gameId, userId }) => fightService.quit(gameId, userId));
