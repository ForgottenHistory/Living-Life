import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { cityLifeService } from '$lib/server/services/cityLifeService';

// POST /api/games/[gameId]/outfit/buy - Buy an outfit at the clothing store ({ outfitId })
export const POST = gameAction('buy clothes', async ({ gameId, userId, body }) => {
	if (typeof body.outfitId !== 'string') throw new GameActionError('outfitId is required', 400);
	return cityLifeService.buyOutfit(gameId, userId, body.outfitId);
});
