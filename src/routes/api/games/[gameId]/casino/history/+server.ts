import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/history - The rounds before one ({ before }: a round id), for "Show more"
export const POST = gameAction('load casino history', ({ gameId, userId, body }) => casinoService.olderRounds(gameId, userId, body.before));
