import { gameAction } from '$lib/server/gameEndpoint';
import { arcadeService } from '$lib/server/services/arcadeService';

// POST /api/games/[gameId]/computer/arcade/start - Start an arcade round (the server times it)
export const POST = gameAction('start the round', async ({ gameId, userId }) => arcadeService.start(gameId, userId));
