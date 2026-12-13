import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// POST /api/phone/[characterId]/send - Text a contact in the active life.
// Takes TEXT_MINUTES; returns the thread, the game (its clock moved) and
// `problems`: what went wrong on the way to a photo, if anything (the reply
// still came).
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
		// Empty (Generate): you send nothing and they text again
		const message = typeof body.message === 'string' ? body.message.trim() : '';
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
