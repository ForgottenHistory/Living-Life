import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/post - Post on Lens from where you are ({ caption, photo? }); no time
export const POST = gameAction('post', ({ gameId, userId, body }) => socialService.post(gameId, userId, body.caption, body.photo));
