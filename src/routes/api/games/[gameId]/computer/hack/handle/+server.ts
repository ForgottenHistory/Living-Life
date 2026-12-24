import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/handle - Pick or change the name you go by ({ handle })
export const POST = gameAction('set the handle', async ({ gameId, userId, body }) => {
	if (typeof body.handle !== 'string') throw new GameActionError('handle is required', 400);
	return hackService.setHandle(gameId, userId, body.handle);
});
