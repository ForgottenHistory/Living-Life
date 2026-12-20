import { gameAction } from '$lib/server/gameEndpoint';
import { casinoService } from '$lib/server/services/casinoService';

// POST /api/games/[gameId]/casino/mines/reveal - Turn a tile ({ tile })
export const POST = gameAction('turn a tile', ({ gameId, userId, body }) => casinoService.revealMine(gameId, userId, body.tile));
