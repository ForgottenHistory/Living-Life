import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/go - Go to an address ({ address, quiet }): the page, and the minutes it took
export const POST = gameAction('open the page', async ({ gameId, userId, body }) => webService.go(gameId, userId, String(body.address ?? ''), body.quiet === true));
