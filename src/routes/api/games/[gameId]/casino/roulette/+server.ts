import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/roulette - One spin ({ bet, pick: { kind, dozen?, number? } })
export const POST = gameAction('spin the wheel', ({ gameId, userId, body }) =>
	casinoService.spinRoulette(gameId, userId, body.bet, body.pick)
);
