import { gameAction } from '$lib/server/gameEndpoint';
import { gameService } from '$lib/server/services/gameService';
import { peopleService } from '$lib/server/services/peopleService';

// POST /api/games/[gameId]/favours/decline - Say no to (or back out of) a favour ({ favourId }). No time.
export const POST = gameAction('decline the favour', async ({ gameId, userId, body }) => {
	const game = await gameService.getGameById(gameId, userId);
	if (!game) return null;
	return { game: await peopleService.decline(game, userId, Number(body.favourId)) };
});
