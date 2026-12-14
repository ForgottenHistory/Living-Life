import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';

// POST /api/scenes/[conversationId]/move - Go somewhere else together
// ({ locationId }): costs the travel time, the encounter goes on there, and
// the narrator describes the way over. → { game, message, problems }
export const POST: RequestHandler = async ({ params, cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	const conversationId = parseInt(params.conversationId!);
	if (isNaN(conversationId)) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	const body = await request.json().catch(() => ({}));
	if (typeof body?.locationId !== 'string') return json({ error: 'Where to?' }, { status: 400 });

	try {
		const result = await sceneService.moveTogether(conversationId, parseInt(userId), body.locationId);
		if (!result) return json({ error: 'Conversation not found' }, { status: 404 });
		return json(result);
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to go somewhere together:', error);
		return json({ error: 'Failed to go there' }, { status: 500 });
	}
};
