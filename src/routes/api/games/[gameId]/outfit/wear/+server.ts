import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { cityLifeService } from '$lib/server/services/cityLifeService';

// POST /api/games/[gameId]/outfit/wear - Change into an outfit you own, at home ({ outfitId })
export const POST = gameAction('change clothes', async ({ gameId, userId, body }) => {
	if (typeof body.outfitId !== 'string') throw new GameActionError('outfitId is required', 400);
	return cityLifeService.wear(gameId, userId, body.outfitId);
});
