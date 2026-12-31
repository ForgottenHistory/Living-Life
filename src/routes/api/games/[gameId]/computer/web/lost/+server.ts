import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/lost - An address you haven't been to
export const POST = gameAction('find somewhere to go', async ({ gameId, userId }) => webService.lost(gameId, userId));
