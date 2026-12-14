import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService, GameActionError } from '$lib/server/services/gameService';

// POST /api/games/[gameId]/call-over - Ask a contact to come and meet you here ({ characterId })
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
	if (!data || !Number.isInteger(data.characterId)) {
		return json({ error: 'characterId is required' }, { status: 400 });
	}

	try {
		const result = await gameService.callOver(gameId, parseInt(userId), data.characterId);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to call someone over:', error);
		return json({ error: 'Failed to call them over' }, { status: 500 });
	}
};
