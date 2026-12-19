import { gameAction } from '$lib/server/gameEndpoint';
import { financeService } from '$lib/server/services/financeService';

// POST /api/games/[gameId]/credit/borrow - Draw on the credit line ({ amount }); no time
export const POST = gameAction('borrow', ({ gameId, userId, body }) => financeService.borrow(gameId, userId, body.amount));
