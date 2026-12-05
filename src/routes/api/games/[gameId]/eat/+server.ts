import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService, GameActionError } from '$lib/server/services/gameService';

// POST /api/games/[gameId]/eat - Eat a meal where you are ({ mealId })
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const gameId = parseInt(params.gameId);
	if (!Number.isFinite(gameId)) {
		return json({ error: 'Invalid game id' }, { status: 400 });
	}

	const data = await request.json().catch(() => null);
	if (!data || typeof data.mealId !== 'string') {
		return json({ error: 'mealId is required' }, { status: 400 });
	}

	try {
		const result = await gameService.eat(gameId, parseInt(userId), data.mealId);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to eat:', error);
		return json({ error: 'Failed to eat' }, { status: 500 });
	}
};
