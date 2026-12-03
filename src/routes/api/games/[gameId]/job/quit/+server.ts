import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameService';
import { employmentService } from '$lib/server/services/employmentService';

// POST /api/games/[gameId]/job/quit - Leave your current job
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
		const game = await employmentService.quit(gameId, parseInt(userId));
		if (!game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json({ game });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to quit job:', error);
		return json({ error: 'Failed to quit job' }, { status: 500 });
	}
};
