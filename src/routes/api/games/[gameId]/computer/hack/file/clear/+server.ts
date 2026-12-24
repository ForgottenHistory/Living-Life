import { gameAction } from '$lib/server/gameEndpoint';
import { hackService } from '$lib/server/services/hackService';

// POST /api/games/[gameId]/computer/hack/file/clear - Delete every file you've sold
export const POST = gameAction('clear the vault', async ({ gameId, userId }) => hackService.clearSold(gameId, userId));
