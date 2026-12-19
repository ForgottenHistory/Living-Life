import { gameAction } from '$lib/server/gameEndpoint';
import { employmentService } from '$lib/server/services/employmentService';

// POST /api/games/[gameId]/hustle - Do a side hustle ({ hustleId }: 'courier' | 'busking')
export const POST = gameAction('do a side hustle', ({ gameId, userId, body }) =>
	employmentService.hustle(gameId, userId, String(body.hustleId ?? ''))
);
