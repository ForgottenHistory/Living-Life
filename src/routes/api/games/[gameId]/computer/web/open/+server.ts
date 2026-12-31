import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/open - Open the browser: your bookmarks and history
export const POST = gameAction('open the browser', async ({ gameId, userId }) => webService.open(gameId, userId));
