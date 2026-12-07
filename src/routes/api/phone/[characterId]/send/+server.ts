import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// POST /api/phone/[characterId]/send - Text a contact in the active life.
// Takes TEXT_MINUTES; returns the thread and the game (its clock moved).
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	try {
		const body = await request.json().catch(() => ({}));
		const message = typeof body.message === 'string' ? body.message.trim() : '';
		if (!message) {
			return json({ error: 'Message is required' }, { status: 400 });
		}
		const result = await textService.send(parseInt(userId), characterId, message);
		if (!result) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to send text:', error);
		return json({ error: 'Failed to send text' }, { status: 500 });
	}
};
