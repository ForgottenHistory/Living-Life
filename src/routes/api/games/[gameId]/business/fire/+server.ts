import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/fire - Let a staff member go ({ staffId })
export const POST = gameAction('let them go', ({ gameId, userId, body }) => businessService.fire(gameId, userId, body.staffId));
