import { gameAction } from '$lib/server/gameEndpoint';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/finish - Disconnect, or be traced: the time passes and the haul is settled
export const POST = gameAction('disconnect', ({ gameId, userId }) => hackService.finish(gameId, userId));
