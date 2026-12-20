import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/follow - Follow or unfollow someone on Lens ({ characterId }); no time
export const POST = gameAction('follow', ({ gameId, userId, body }) => socialService.follow(gameId, userId, body.characterId));
