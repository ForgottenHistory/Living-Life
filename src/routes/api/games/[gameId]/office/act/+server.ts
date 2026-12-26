import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { officeService } from '$lib/server/services/officeService';
import { isOfficeAction } from '$lib/game/office';

// POST /api/games/[gameId]/office/act - An hour at the office ({ action, target?: whose desk, or who to have lunch with })
export const POST = gameAction('do that', async ({ gameId, userId, body }) => {
	if (!isOfficeAction(body.action)) throw new GameActionError('No such thing to do', 400);
	return officeService.act(gameId, userId, body.action, body.target == null ? null : String(body.target));
});
