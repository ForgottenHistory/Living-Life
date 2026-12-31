import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/press - Something on a page, pressed ({ what, address, key, name })
export const POST = gameAction('press that', async ({ gameId, userId, body }) => 
	webService.press(gameId, userId, body.what, { address: body.address, key: body.key, name: body.name })
);
