import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService } from '$lib/server/services/gameService';
import { WAIT_HOURS } from '$lib/game/clock';

// POST /api/games/[gameId]/wait - Let WAIT_HOURS pass where you are
export const POST: RequestHandler = async ({ cookies, params }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const gameId = parseInt(params.gameId);
	if (!Number.isFinite(gameId)) {
		return json({ error: 'Invalid game id' }, { status: 400 });
	}

	try {
		const result = await gameService.wait(gameId, parseInt(userId), WAIT_HOURS);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		console.error('Failed to wait:', error);
		return json({ error: 'Failed to wait' }, { status: 500 });
	}
};
