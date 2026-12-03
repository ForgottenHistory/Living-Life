import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService } from '$lib/server/services/gameService';

// DELETE /api/games/[gameId] - Delete a life and everything in it
export const DELETE: RequestHandler = async ({ cookies, params }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const gameId = parseInt(params.gameId);
	if (!Number.isFinite(gameId)) {
		return json({ error: 'Invalid game id' }, { status: 400 });
	}

	try {
		const deleted = await gameService.deleteGame(gameId, parseInt(userId));
		if (!deleted) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json({ success: true });
	} catch (error) {
		console.error('Failed to delete game:', error);
		return json({ error: 'Failed to delete game' }, { status: 500 });
	}
};
