import { gameAction } from '$lib/server/gameEndpoint';
import { homeLifeService } from '$lib/server/services/homeLifeService';

// POST /api/games/[gameId]/roommate/leave - Ask your roommate to move out
export const POST = gameAction('ask your roommate to move out', async ({ gameId, userId }) => homeLifeService.moveOut(gameId, userId));
