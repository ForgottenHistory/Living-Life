import { gameAction } from '$lib/server/gameEndpoint';
import { housingService } from '$lib/server/services/housingService';

// POST /api/games/[gameId]/home/pay - Pay off rent you owe
export const POST = gameAction('pay rent', ({ gameId, userId }) => housingService.payOwed(gameId, userId));
