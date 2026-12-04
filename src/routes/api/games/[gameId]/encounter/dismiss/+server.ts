import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { encounterService } from '$lib/server/services/encounterService';

// POST /api/games/[gameId]/encounter/dismiss - Ignore whoever you've run into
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
		const game = await encounterService.dismiss(gameId, parseInt(userId));
		if (!game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json({ game });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to dismiss encounter:', error);
		return json({ error: 'Failed to dismiss encounter' }, { status: 500 });
	}
};
