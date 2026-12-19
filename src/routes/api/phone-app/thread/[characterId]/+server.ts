import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { threadData } from '$lib/server/phoneData';

// GET /api/phone-app/thread/[characterId] - A text thread, for the phone's
// Messages app: the same data as the page at /phone/[characterId]
export const GET: RequestHandler = async ({ cookies, params }) => {
	const userId = parseInt(cookies.get('userId') ?? '');
	if (!Number.isFinite(userId)) return json({ error: 'Unauthorized' }, { status: 401 });
	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) return json({ error: 'Invalid contact' }, { status: 400 });
	try {
		const thread = await threadData(userId, characterId);
		if (!thread) return json({ error: 'Not in your phone' }, { status: 404 });
		// They're right here (your encounter): talk to them, don't text them
		if (thread.nearby !== undefined) return json({ error: 'They are right here. Talk to them in person.' }, { status: 409 });
		return json(thread);
	} catch (error) {
		console.error('Failed to load the thread:', error);
		return json({ error: 'Failed to load the thread' }, { status: 500 });
	}
};
