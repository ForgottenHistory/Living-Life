import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { undertowService } from '$lib/server/services/undertowService';

// POST /api/games/[gameId]/computer/undertow/job - Take a job ({ offerId })
export const POST = gameAction('take the job', async ({ gameId, userId, body }) => {
	if (typeof body.offerId !== 'string') throw new GameActionError('offerId is required', 400);
	return undertowService.takeJob(gameId, userId, body.offerId);
});
