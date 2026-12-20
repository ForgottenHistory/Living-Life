import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/delete - Delete a post of yours ({ postId }); no time
export const POST = gameAction('delete the post', ({ gameId, userId, body }) => socialService.remove(gameId, userId, body.postId));
