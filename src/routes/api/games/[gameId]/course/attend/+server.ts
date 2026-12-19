import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/course/attend - Attend a session of a course you're in ({ courseId })
export const POST = gameAction('attend class', async ({ gameId, userId, body }) => {
	if (typeof body.courseId !== 'string') throw new GameActionError('courseId is required', 400);
	return trainingService.attend(gameId, userId, body.courseId);
});
