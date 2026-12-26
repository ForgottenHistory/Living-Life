import { gameAction } from '$lib/server/gameEndpoint';
import { officeService } from '$lib/server/services/officeService';

// POST /api/games/[gameId]/office/leave - Clock out of the office early
export const POST = gameAction('clock out', ({ gameId, userId }) => officeService.leave(gameId, userId));
