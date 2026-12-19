import { gameAction } from '$lib/server/gameEndpoint';
import { financeService } from '$lib/server/services/financeService';

// POST /api/games/[gameId]/credit/repay - Pay down the credit line ({ amount }); no time
export const POST = gameAction('repay', ({ gameId, userId, body }) => financeService.repay(gameId, userId, body.amount));
