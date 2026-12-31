import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/thats-me - Missed Connections: say it is about you ({ key })
export const POST = gameAction('pass that on', async ({ gameId, userId, body }) => webService.thatsMe(gameId, userId, body.key));
