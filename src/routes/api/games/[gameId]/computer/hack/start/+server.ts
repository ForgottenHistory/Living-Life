import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/start - Connect through an opening ({ opening }) or to the practice box ({ practice: true }); the trace starts
export const POST = gameAction('connect', async ({ gameId, userId, body }) => {
	if (body.practice === true) return hackService.start(gameId, userId, null);
	if (typeof body.opening === 'string') return hackService.start(gameId, userId, body.opening);
	throw new GameActionError('opening or practice is required', 400);
});
