import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/rewind - Undo your last pass on Spark (paid tiers); no time
export const POST = gameAction('rewind', ({ gameId, userId }) => datingService.rewind(gameId, userId));
