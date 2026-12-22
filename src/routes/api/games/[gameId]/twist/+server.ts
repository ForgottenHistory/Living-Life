import { gameAction } from '$lib/server/gameEndpoint';
import { twistService } from '$lib/server/services/twistService';

// POST /api/games/[gameId]/twist - What you do about the plot twist in front of you ({ twistId, choice })
export const POST = gameAction('answer a plot twist', ({ gameId, userId, body }) =>
	twistService.answer(gameId, userId, Number(body.twistId), String(body.choice ?? ''))
);
