import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/bookmark - Bookmark a page, or take it off ({ address, on })
export const POST = gameAction('save the bookmark', async ({ gameId, userId, body }) => webService.bookmark(gameId, userId, String(body.address ?? ''), body.on === true));
