import { gameAction } from '$lib/server/gameEndpoint';
import { financeService } from '$lib/server/services/financeService';

// POST /api/games/[gameId]/bank/withdraw - Savings to cash ({ amount }); no time
export const POST = gameAction('withdraw', ({ gameId, userId, body }) => financeService.withdraw(gameId, userId, body.amount));
