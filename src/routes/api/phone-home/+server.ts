import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { activeLife, phoneView } from '$lib/server/phoneData';

// GET /api/phone-home - What the phone shows for the active life ({ phone: null } without one)
export const GET: RequestHandler = async ({ cookies }) => {
	const userId = parseInt(cookies.get('userId') ?? '');
	if (!Number.isFinite(userId)) return json({ error: 'Unauthorized' }, { status: 401 });
	try {
		const game = await activeLife(userId);
		return json({ phone: game ? await phoneView(game, { id: userId }) : null });
	} catch (error) {
		console.error('Failed to load the phone:', error);
		return json({ error: 'Failed to load the phone' }, { status: 500 });
	}
};
