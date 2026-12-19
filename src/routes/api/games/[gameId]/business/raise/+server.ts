import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/raise - Answer a raise request ({ staffId, give })
export const POST = gameAction('answer the raise', ({ gameId, userId, body }) =>
	businessService.answerRaise(gameId, userId, body.staffId, body.give === true)
);
