import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/swipe - Like, Super Like or pass on a Spark profile ({ characterId, like, superLike? }); no time
export const POST = gameAction('swipe', ({ gameId, userId, body }) =>
	datingService.swipe(gameId, userId, Number(body.characterId), body.like === true, body.superLike === true)
);
