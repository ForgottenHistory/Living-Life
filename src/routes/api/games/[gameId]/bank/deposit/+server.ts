import { gameAction } from '$lib/server/gameEndpoint';
import { financeService } from '$lib/server/services/financeService';

// POST /api/games/[gameId]/bank/deposit - Cash into savings ({ amount }); no time
export const POST = gameAction('deposit', ({ gameId, userId, body }) => financeService.deposit(gameId, userId, body.amount));
