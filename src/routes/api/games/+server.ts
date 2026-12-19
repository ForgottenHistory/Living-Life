import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { gameService } from '$lib/server/services/gameService';
import { getAspiration } from '$lib/game/goals';

// POST /api/games - Start a new life (becomes the active game)
export const POST: RequestHandler = async ({ cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const data = await request.json().catch(() => null);
	if (!data || typeof data.cityName !== 'string' || data.cityName.trim().length === 0) {
		return json({ error: 'City name is required' }, { status: 400 });
	}

	let startingMoney: number | undefined;
	if (data.startingMoney !== undefined && data.startingMoney !== null && data.startingMoney !== '') {
		startingMoney = Number(data.startingMoney);
		if (!Number.isFinite(startingMoney) || startingMoney < 0) {
			return json({ error: 'Starting money must be zero or more' }, { status: 400 });
		}
	}

	// A life goal is optional (goals.ts)
	const aspiration = data.aspiration ? getAspiration(String(data.aspiration)) : null;
	if (data.aspiration && !aspiration) {
		return json({ error: 'No such aspiration' }, { status: 400 });
	}

	try {
		const game = await gameService.createGame(parseInt(userId), {
			cityName: data.cityName,
			startingMoney,
			aspiration: aspiration?.id ?? null
		});
		return json({ game }, { status: 201 });
	} catch (error) {
		console.error('Failed to create game:', error);
		return json({ error: 'Failed to start a new life' }, { status: 500 });
	}
};
