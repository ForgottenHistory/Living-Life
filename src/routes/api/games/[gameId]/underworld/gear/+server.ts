import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/gear - Buy heist gear from the fixer ({ tier })
export const POST = gameAction('buy gear', ({ gameId, userId, body }) => underworldService.buyGear(gameId, userId, Number(body.tier)));
