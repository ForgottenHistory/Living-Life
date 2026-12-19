import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/boost - Use a Spark Boost; no time
export const POST = gameAction('boost', ({ gameId, userId }) => datingService.boost(gameId, userId));
