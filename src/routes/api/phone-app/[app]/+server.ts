import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { activeLife, casinoData, hopiumData, lensData, marketsData, sparkData } from '$lib/server/phoneData';

// GET /api/phone-app/[app] - What one of the phone's bigger apps shows
// (markets | hopium | spark | lens | casino): the same data as its own page's load
export const GET: RequestHandler = async ({ cookies, params }) => {
	const userId = parseInt(cookies.get('userId') ?? '');
	if (!Number.isFinite(userId)) return json({ error: 'Unauthorized' }, { status: 401 });
	try {
		const game = await activeLife(userId);
		if (!game) return json({ error: 'No active life' }, { status: 404 });
		const user = { id: userId };
		switch (params.app) {
			case 'markets':
				return json(await marketsData(game));
			case 'hopium':
				return json(await hopiumData(game));
			case 'spark':
				return json(await sparkData(game, user));
			case 'lens':
				return json(await lensData(game, user));
			case 'casino':
				return json(await casinoData(game));
			default:
				return json({ error: 'No such app' }, { status: 404 });
		}
	} catch (error) {
		console.error(`Failed to load the ${params.app} app:`, error);
		return json({ error: 'Failed to load the app' }, { status: 500 });
	}
};
