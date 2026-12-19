import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/manage - Work hours at your own business ({ businessId, hours })
export const POST = gameAction('manage', ({ gameId, userId, body }) => businessService.manage(gameId, userId, body.businessId, body.hours));
