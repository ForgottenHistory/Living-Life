import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/like - Like or unlike a contact's Lens post ({ postId }); no time
export const POST = gameAction('like the post', ({ gameId, userId, body }) => socialService.like(gameId, userId, body.postId));
