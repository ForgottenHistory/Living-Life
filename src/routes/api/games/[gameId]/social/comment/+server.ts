import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/comment - Comment on a Lens post ({ postId, text }); no time
export const POST = gameAction('comment', ({ gameId, userId, body }) =>
	socialService.comment(gameId, userId, body.postId, body.text)
);
