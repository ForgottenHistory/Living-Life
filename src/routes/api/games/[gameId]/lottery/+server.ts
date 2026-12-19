import { gameAction } from '$lib/server/gameEndpoint';
import { marketService } from '$lib/server/services/marketService';

// POST /api/games/[gameId]/lottery - Buy quick-pick tickets ({ count }, default 1); no time
export const POST = gameAction('buy lottery tickets', ({ gameId, userId, body }) =>
	marketService.buyTickets(gameId, userId, body.count ?? 1)
);
