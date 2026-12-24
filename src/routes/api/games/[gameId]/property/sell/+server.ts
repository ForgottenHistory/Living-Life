import { gameAction } from '$lib/server/gameEndpoint';
import { propertyService } from '$lib/server/services/propertyService';

// POST /api/games/[gameId]/property/sell - Sell a property you own ({ propertyId }), at Keystone Realty
export const POST = gameAction('sell the property', ({ gameId, userId, body }) => propertyService.sell(gameId, userId, body.propertyId));
