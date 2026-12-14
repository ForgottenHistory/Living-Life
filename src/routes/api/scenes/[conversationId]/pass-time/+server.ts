import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';

// POST /api/scenes/[conversationId]/pass-time - Let time pass together where
// you are ({ minutes }): the encounter goes on, and the narrator covers the
// time between. → { game, message, problems }
export const POST: RequestHandler = async ({ params, cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	const conversationId = parseInt(params.conversationId!);
	if (isNaN(conversationId)) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	const body = await request.json().catch(() => ({}));

	try {
		const result = await sceneService.passTime(conversationId, parseInt(userId), body?.minutes);
		if (!result) return json({ error: 'Conversation not found' }, { status: 404 });
		return json(result);
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to let time pass:', error);
		return json({ error: 'Failed to let time pass' }, { status: 500 });
	}
};
