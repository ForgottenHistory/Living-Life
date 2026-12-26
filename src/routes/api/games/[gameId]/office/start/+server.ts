import { gameAction } from '$lib/server/gameEndpoint';
import { officeService } from '$lib/server/services/officeService';

// POST /api/games/[gameId]/office/start - Sit down at your desk at the office
export const POST = gameAction('start the day', ({ gameId, userId }) => officeService.start(gameId, userId));
