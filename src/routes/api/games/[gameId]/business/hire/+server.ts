import { gameAction } from '$lib/server/gameEndpoint';
import { businessService } from '$lib/server/services/businessService';

// POST /api/games/[gameId]/business/hire - Hire one of this week's applicants ({ businessId, characterId })
export const POST = gameAction('hire', ({ gameId, userId, body }) => businessService.hire(gameId, userId, body.businessId, body.characterId));
