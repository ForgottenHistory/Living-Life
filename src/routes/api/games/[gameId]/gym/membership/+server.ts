import { gameAction } from '$lib/server/gameEndpoint';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/gym/membership - Buy a week's gym membership (at the gym)
export const POST = gameAction('buy a membership', async ({ gameId, userId }) => trainingService.buyMembership(gameId, userId));
