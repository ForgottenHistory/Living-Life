import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/file - Use a stolen file ({ fileId, use: 'sell' | 'leak' | 'blackmail' | 'save' | 'unsave' | 'delete' })
export const POST = gameAction('use the file', async ({ gameId, userId, body }) => {
	if (typeof body.fileId !== 'number' || typeof body.use !== 'string') throw new GameActionError('fileId and use are required', 400);
	return hackService.useFile(gameId, userId, body.fileId, body.use);
});
