import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/sell - Sell a business you own ({ businessId })
export const POST = gameAction('sell the business', ({ gameId, userId, body }) => businessService.sell(gameId, userId, body.businessId));
