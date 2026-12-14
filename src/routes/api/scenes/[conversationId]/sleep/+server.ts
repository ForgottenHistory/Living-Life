import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';
import { WAKE_HOUR } from '$lib/game/clock';

// POST /api/scenes/[conversationId]/sleep - Sleep with the person you have
// over, at home, until { wakeHour }: the encounter goes on in the morning and
// the narrator writes the waking up. → { game, minutes, message, problems }
export const POST: RequestHandler = async ({ params, cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	const conversationId = parseInt(params.conversationId!);
	if (isNaN(conversationId)) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	const body = await request.json().catch(() => ({}));

	try {
		const result = await sceneService.sleepTogether(conversationId, parseInt(userId), body?.wakeHour ?? WAKE_HOUR);
		if (!result) return json({ error: 'Conversation not found' }, { status: 404 });
		return json(result);
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to sleep together:', error);
		return json({ error: 'Failed to sleep' }, { status: 500 });
	}
};
