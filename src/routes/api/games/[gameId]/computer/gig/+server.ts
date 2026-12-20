import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/gig - Do a freelance gig on the home computer ({ gigId })
export const POST = gameAction('do the gig', async ({ gameId, userId, body }) => {
	if (typeof body.gigId !== 'string') throw new GameActionError('gigId is required', 400);
	return computerService.gig(gameId, userId, body.gigId);
});
