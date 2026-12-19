import { gameAction } from '$lib/server/gameEndpoint';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/cook - Cook a meal at home from groceries, and eat it
export const POST = gameAction('cook', async ({ gameId, userId }) => trainingService.cook(gameId, userId));
