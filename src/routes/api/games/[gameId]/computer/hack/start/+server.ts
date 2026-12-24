import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/start - Connect to a target ({ characterId } or { markId }); the trace starts
export const POST = gameAction('connect', async ({ gameId, userId, body }) => {
	if (typeof body.markId === 'string') return hackService.start(gameId, userId, { markId: body.markId });
	if (typeof body.characterId === 'number') return hackService.start(gameId, userId, { characterId: body.characterId });
	throw new GameActionError('characterId or markId is required', 400);
});
