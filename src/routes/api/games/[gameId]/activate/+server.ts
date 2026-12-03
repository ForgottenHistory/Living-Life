import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService } from '$lib/server/services/gameService';

// POST /api/games/[gameId]/activate - Make this the life being played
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
		const game = await gameService.setActiveGame(gameId, parseInt(userId));
		if (!game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json({ game });
	} catch (error) {
		console.error('Failed to activate game:', error);
		return json({ error: 'Failed to switch game' }, { status: 500 });
	}
};
