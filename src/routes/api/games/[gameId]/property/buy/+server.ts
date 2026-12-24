import { gameAction } from '$lib/server/gameEndpoint';
import { propertyService } from '$lib/server/services/propertyService';

// POST /api/games/[gameId]/property/buy - Buy a property to let out ({ propertyId }), at Keystone Realty
export const POST = gameAction('buy the property', ({ gameId, userId, body }) => propertyService.buy(gameId, userId, body.propertyId));
