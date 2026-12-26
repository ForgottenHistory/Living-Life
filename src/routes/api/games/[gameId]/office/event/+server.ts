import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { officeService } from '$lib/server/services/officeService';

// POST /api/games/[gameId]/office/event - Deal with what's happened at the office ({ choice })
export const POST = gameAction('do that', async ({ gameId, userId, body }) => {
	if (typeof body.choice !== 'string') throw new GameActionError('choice must be a string', 400);
	return officeService.event(gameId, userId, body.choice);
});
