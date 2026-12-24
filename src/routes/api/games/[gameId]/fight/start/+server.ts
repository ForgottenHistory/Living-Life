import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { fightService } from '$lib/server/services/fightService';

// POST /api/games/[gameId]/fight/start - Fight whoever's next on the ladder ({ bet?: on yourself })
export const POST = gameAction('start the fight', async ({ gameId, userId, body }) => {
	const bet = body.bet ?? 0;
	if (typeof bet !== 'number') throw new GameActionError('bet must be a number', 400);
	return fightService.start(gameId, userId, bet);
});
