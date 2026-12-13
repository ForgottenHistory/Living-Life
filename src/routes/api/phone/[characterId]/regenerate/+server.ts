import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// POST /api/phone/[characterId]/regenerate - Write their last reply again, as
// another version (swipe). A reroll of the same moment: takes no time.
// Returns the thread and `problems` (as send).
export const POST: RequestHandler = async ({ cookies, params }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	try {
		const result = await textService.reroll(parseInt(userId), characterId);
		if (!result) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to regenerate text:', error);
		return json({ error: 'Failed to regenerate' }, { status: 500 });
	}
};
