import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/bait - Send someone you know a link ({ characterId }); whether they click takes a few days
export const POST = gameAction('send the bait', async ({ gameId, userId, body }) => {
	if (typeof body.characterId !== 'number') throw new GameActionError('characterId is required', 400);
	return hackService.sendBait(gameId, userId, body.characterId);
});
