import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/file/auto - Delete files as soon as they're sold, or not ({ on: boolean })
export const POST = gameAction('change the vault', async ({ gameId, userId, body }) => {
	if (typeof body.on !== 'boolean') throw new GameActionError('on is required', 400);
	return hackService.setAutoDelete(gameId, userId, body.on);
});
