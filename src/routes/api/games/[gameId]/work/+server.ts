import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameService';
import { employmentService } from '$lib/server/services/employmentService';
import { parseMiniGameScore } from '$lib/game/minigames';

// POST /api/games/[gameId]/work - Work the rest of the current shift ({ miniGame?: 0-1, endHour?: clock-out hour })
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const gameId = parseInt(params.gameId);
	if (!Number.isFinite(gameId)) {
		return json({ error: 'Invalid game id' }, { status: 400 });
	}

	const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
	try {
		const result = await employmentService.work(gameId, parseInt(userId), parseMiniGameScore(body.miniGame), typeof body.endHour === 'number' ? body.endHour : null);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to work shift:', error);
		return json({ error: 'Failed to work shift' }, { status: 500 });
	}
};
