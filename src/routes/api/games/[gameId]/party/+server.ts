import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { homeLifeService } from '$lib/server/services/homeLifeService';

// POST /api/games/[gameId]/party - Throw a party at home ({ guestIds })
export const POST = gameAction('throw a party', async ({ gameId, userId, body }) => {
	const ids = body.guestIds;
	if (!Array.isArray(ids) || !ids.every((id) => typeof id === 'number')) throw new GameActionError('guestIds is required', 400);
	return homeLifeService.throwParty(gameId, userId, ids as number[]);
});
