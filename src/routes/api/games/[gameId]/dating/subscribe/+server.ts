import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/subscribe - Start or switch a Spark plan ({ tier, weeks }); no time
export const POST = gameAction('subscribe', ({ gameId, userId, body }) => datingService.subscribe(gameId, userId, body.tier, body.weeks));
