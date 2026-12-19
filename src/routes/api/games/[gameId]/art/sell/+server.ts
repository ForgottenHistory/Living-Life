import { gameAction } from '$lib/server/gameEndpoint';
import { trainingService } from '$lib/server/services/trainingService';

// POST /api/games/[gameId]/art/sell - Sell a finished piece (→ { game, price })
export const POST = gameAction('sell a piece', async ({ gameId, userId }) => trainingService.sellPiece(gameId, userId));
