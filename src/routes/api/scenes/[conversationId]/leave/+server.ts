import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { sceneService } from '$lib/server/services/sceneService';

// POST /api/scenes/[conversationId]/leave - Walk away. Ends the encounter.
export const POST: RequestHandler = async ({ cookies, params }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const conversationId = parseInt(params.conversationId);
	if (!Number.isFinite(conversationId)) {
		return json({ error: 'Invalid conversation id' }, { status: 400 });
	}

	try {
		const game = await sceneService.leave(conversationId, parseInt(userId));
		if (!game) {
			return json({ error: 'Scene not found' }, { status: 404 });
		}
		return json({ game });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to leave:', error);
		return json({ error: 'Failed to leave' }, { status: 500 });
	}
};
