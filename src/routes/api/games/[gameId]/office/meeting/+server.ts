import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { officeService } from '$lib/server/services/officeService';
import { isApproach } from '$lib/game/office';

// POST /api/games/[gameId]/office/meeting - One round of a pitch ({ approach } or { lean: whose secret you mention })
export const POST = gameAction('say that', async ({ gameId, userId, body }) => {
	if (typeof body.lean === 'string') return officeService.meeting(gameId, userId, { lean: body.lean });
	if (!isApproach(body.approach)) throw new GameActionError('No such thing to say', 400);
	return officeService.meeting(gameId, userId, { approach: body.approach });
});
