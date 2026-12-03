import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService, GameActionError } from '$lib/server/services/gameService';
import { WAKE_HOUR } from '$lib/game/clock';

// POST /api/games/[gameId]/sleep - Sleep at home until { wakeHour } (default WAKE_HOUR)
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const gameId = parseInt(params.gameId);
	if (!Number.isFinite(gameId)) {
		return json({ error: 'Invalid game id' }, { status: 400 });
	}

	const data = await request.json().catch(() => ({}));
	const wakeHour = data?.wakeHour ?? WAKE_HOUR;
	if (typeof wakeHour !== 'number') {
		return json({ error: 'wakeHour must be a number' }, { status: 400 });
	}

	try {
		const result = await gameService.sleep(gameId, parseInt(userId), wakeHour);
		if (!result) {
			return json({ error: 'Game not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to sleep:', error);
		return json({ error: 'Failed to sleep' }, { status: 500 });
	}
};
