import { gameAction } from '$lib/server/gameEndpoint';
import { gameService } from '$lib/server/services/gameService';
import { peopleService } from '$lib/server/services/peopleService';

// POST /api/games/[gameId]/favours/accept - Say yes to a favour ({ favourId }). No time.
export const POST = gameAction('accept the favour', async ({ gameId, userId, body }) => {
	const game = await gameService.getGameById(gameId, userId);
	if (!game) return null;
	return { game: await peopleService.accept(game, userId, Number(body.favourId)) };
});
