import { gameAction } from '$lib/server/gameEndpoint';
import { socialService } from '$lib/server/services/socialService';

// POST /api/games/[gameId]/social/bio - Write your Lens bio ({ bio }); no time
export const POST = gameAction('save your bio', ({ gameId, userId, body }) => socialService.setBio(gameId, userId, body.bio));
