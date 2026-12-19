import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { goalsService } from '$lib/server/services/goalsService';

// POST /api/games/[gameId]/aspiration - Choose or change your life goal ({ aspirationId })
export const POST = gameAction('set aspiration', async ({ gameId, userId, body }) => {
	if (typeof body.aspirationId !== 'string') throw new GameActionError('aspirationId is required', 400);
	return goalsService.setAspiration(gameId, userId, body.aspirationId);
});
