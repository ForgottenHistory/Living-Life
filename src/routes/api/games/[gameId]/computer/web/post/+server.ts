import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/post - Write on a board ({ board, parent, subject, content, stars, place })
export const POST = gameAction('post that', async ({ gameId, userId, body }) => 
	webService.post(gameId, userId, { board: body.board, parent: body.parent, subject: body.subject, content: body.content, stars: body.stars, place: body.place })
);
