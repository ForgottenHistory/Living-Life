import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { fightService } from '$lib/server/services/fightService';
import { isMove } from '$lib/game/fightclub';

// POST /api/games/[gameId]/fight/move - One exchange in the ring ({ move: jab | swing | slip | guard })
export const POST = gameAction('throw that', async ({ gameId, userId, body }) => {
	if (!isMove(body.move)) throw new GameActionError('No such move', 400);
	return fightService.move(gameId, userId, body.move);
});
