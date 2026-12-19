import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { trainingService } from '$lib/server/services/trainingService';
import { parseMiniGameScore } from '$lib/game/minigames';

// POST /api/games/[gameId]/train - A training session where you are ({ trainingId, minutes, miniGame?: 0-1 })
export const POST = gameAction('train', async ({ gameId, userId, body }) => {
	if (typeof body.trainingId !== 'string') throw new GameActionError('trainingId is required', 400);
	if (typeof body.minutes !== 'number') throw new GameActionError('minutes is required', 400);
	return trainingService.train(gameId, userId, body.trainingId, body.minutes, parseMiniGameScore(body.miniGame));
});
