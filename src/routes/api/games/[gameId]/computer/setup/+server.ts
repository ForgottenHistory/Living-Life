import { gameAction } from '$lib/server/gameEndpoint';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/setup - Set your computer up in the home you're in
export const POST = gameAction('set up the computer', async ({ gameId, userId }) => computerService.setUp(gameId, userId));
