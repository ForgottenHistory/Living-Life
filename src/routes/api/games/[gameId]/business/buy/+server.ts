import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/buy - Buy a business ({ businessId }), at Keystone Realty or the place itself
export const POST = gameAction('buy the business', ({ gameId, userId, body }) => businessService.buy(gameId, userId, body.businessId));
