import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/buy - Buy a pack of Super Likes or Boosts ({ packId }); no time
export const POST = gameAction('buy a pack', ({ gameId, userId, body }) => datingService.buyPack(gameId, userId, body.packId));
