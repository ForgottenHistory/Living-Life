import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/message - Message someone who follows you back on Lens: they go in your phone ({ characterId }); no time
export const POST = gameAction('message', ({ gameId, userId, body }) => socialService.message(gameId, userId, body.characterId));
