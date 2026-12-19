import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/upgrade - Buy an upgrade ({ businessId, upgradeId })
export const POST = gameAction('upgrade', ({ gameId, userId, body }) => businessService.upgrade(gameId, userId, body.businessId, body.upgradeId));
