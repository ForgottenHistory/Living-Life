import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { sceneService } from '$lib/server/services/sceneService';

// POST /api/games/[gameId]/encounter/engage - Talk to whoever you've run into.
// Returns the conversation to open (engaging again resumes the same one), and
// `problems`: what failed on the way in (the intro, their opening line).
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
		const result = await sceneService.engage(gameId, parseInt(userId));
		if (result === null) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to engage:', error);
		return json({ error: 'Failed to engage' }, { status: 500 });
	}
};
