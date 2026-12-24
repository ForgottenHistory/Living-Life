import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/leech - Take a leech off an account ({ leechId })
export const POST = gameAction('pull the leech', async ({ gameId, userId, body }) => {
	if (typeof body.leechId !== 'number') throw new GameActionError('leechId is required', 400);
	return hackService.pullLeech(gameId, userId, body.leechId);
});
