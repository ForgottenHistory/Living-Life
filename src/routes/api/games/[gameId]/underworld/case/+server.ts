import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/case - Case the casino for the heist
export const POST = gameAction('case the casino', ({ gameId, userId }) => underworldService.caseCasino(gameId, userId));
