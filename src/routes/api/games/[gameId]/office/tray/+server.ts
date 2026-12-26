import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { officeService } from '$lib/server/services/officeService';

// POST /api/games/[gameId]/office/tray - Hand back the in-tray ({ approved: your call on each claim, in order })
export const POST = gameAction('hand back the in-tray', async ({ gameId, userId, body }) => {
	if (!Array.isArray(body.approved) || body.approved.some((v) => typeof v !== 'boolean')) {
		throw new GameActionError('approved must be a list of yes and no', 400);
	}
	return officeService.tray(gameId, userId, body.approved);
});
