import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/slots - One spin ({ bet })
export const POST = gameAction('spin the slots', ({ gameId, userId, body }) => casinoService.spinSlots(gameId, userId, body.bet));
