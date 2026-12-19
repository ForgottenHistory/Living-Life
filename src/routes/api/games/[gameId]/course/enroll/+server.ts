import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/course/enroll - Enrol in a night class at the college ({ courseId })
export const POST = gameAction('enrol', async ({ gameId, userId, body }) => {
	if (typeof body.courseId !== 'string') throw new GameActionError('courseId is required', 400);
	return trainingService.enroll(gameId, userId, body.courseId);
});
