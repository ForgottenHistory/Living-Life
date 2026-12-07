import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';

// GET /api/encounters - The active life's encounters, newest first, and the
// life's current day. Feeds the left sidebar. Empty when there's no active life.
export const GET: RequestHandler = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	try {
		return json(await sceneService.listEncounters(parseInt(userId)));
	} catch (error) {
		console.error('Failed to list encounters:', error);
		return json({ error: 'Failed to list encounters' }, { status: 500 });
	}
};
