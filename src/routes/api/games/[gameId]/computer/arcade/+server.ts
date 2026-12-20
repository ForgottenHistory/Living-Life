import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { arcadeService } from '$lib/server/services/arcadeService';

// POST /api/games/[gameId]/computer/arcade - Record a round in the arcade ({ arcadeId, score })
export const POST = gameAction('record the round', async ({ gameId, userId, body }) => {
	if (typeof body.arcadeId !== 'string') throw new GameActionError('arcadeId is required', 400);
	return arcadeService.play(gameId, userId, body.arcadeId, body.score);
});
