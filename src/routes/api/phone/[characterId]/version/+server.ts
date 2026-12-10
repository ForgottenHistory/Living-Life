import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// POST /api/phone/[characterId]/version - Show another version of their last
// reply ({ index }). Takes no time. Returns the thread.
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	const body = await request.json().catch(() => ({}));
	const index = typeof body.index === 'number' ? body.index : NaN;

	try {
		const result = await textService.showVersion(parseInt(userId), characterId, index);
		if (!result) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to switch version:', error);
		return json({ error: 'Failed to switch version' }, { status: 500 });
	}
};
