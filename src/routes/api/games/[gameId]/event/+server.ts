import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { cityLifeService } from '$lib/server/services/cityLifeService';

// POST /api/games/[gameId]/event - Take part in an event on where you are ({ eventId })
export const POST = gameAction('join the event', async ({ gameId, userId, body }) => {
	if (typeof body.eventId !== 'string') throw new GameActionError('eventId is required', 400);
	return cityLifeService.joinEvent(gameId, userId, body.eventId);
});
