import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameService';
import { employmentService } from '$lib/server/services/employmentService';

// POST /api/games/[gameId]/job/apply - Ask about a job where you are ({ jobId })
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
	if (!data || typeof data.jobId !== 'string') {
		return json({ error: 'jobId is required' }, { status: 400 });
	}

	try {
		const result = await employmentService.apply(gameId, parseInt(userId), data.jobId);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to apply for job:', error);
		return json({ error: 'Failed to apply for job' }, { status: 500 });
	}
};
