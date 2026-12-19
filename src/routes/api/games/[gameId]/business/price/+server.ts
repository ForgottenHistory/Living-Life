import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/price - Set a business's price level ({ businessId, level })
export const POST = gameAction('set prices', ({ gameId, userId, body }) => businessService.setPrice(gameId, userId, body.businessId, body.level));
