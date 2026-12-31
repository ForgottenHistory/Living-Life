import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/deeper - More results for a search ({ address })
export const POST = gameAction('search further', async ({ gameId, userId, body }) => webService.deeper(gameId, userId, String(body.address ?? '')));
