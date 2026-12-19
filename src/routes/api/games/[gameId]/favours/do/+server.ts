import { gameAction } from '$lib/server/gameEndpoint';
import { gameService } from '$lib/server/services/gameService';
import { peopleService } from '$lib/server/services/peopleService';

// POST /api/games/[gameId]/favours/do - Help them move ({ favourId }): takes MOVE_HOURS, at the place and time.
export const POST = gameAction('do the favour', async ({ gameId, userId, body }) => {
	const game = await gameService.getGameById(gameId, userId);
	if (!game) return null;
	const result = await peopleService.doFavour(game, userId, Number(body.favourId));
	return result;
});
