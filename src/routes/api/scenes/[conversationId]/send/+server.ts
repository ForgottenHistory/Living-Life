import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { sceneService } from '$lib/server/services/sceneService';

// POST /api/scenes/[conversationId]/send - Say something in an encounter.
// Keyed on the conversation, as in Tenants: one character can have many.
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const conversationId = parseInt(params.conversationId);
	if (!Number.isFinite(conversationId)) {
		return json({ error: 'Invalid conversation id' }, { status: 400 });
	}

	try {
		const body = await request.json().catch(() => ({}));
		const text = typeof body.message === 'string' ? body.message.trim() : '';
		if (!text) {
			return json({ error: 'Message is required' }, { status: 400 });
		}

		const result = await sceneService.send(conversationId, parseInt(userId), text);
		if (!result) {
			return json({ error: 'Scene not found' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to send message:', error);
		return json({ error: 'Failed to send message' }, { status: 500 });
	}
};
