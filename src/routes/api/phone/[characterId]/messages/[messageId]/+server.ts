import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// One text (a bubble) in a thread. Text-specific rather than the generic
// /api/chat/messages routes: a reply is several rows whose versions live on
// its first row, which the generic edit would overwrite. Neither takes time.
// Both return the thread.

type Result = { messages: unknown[] } | null;

async function handle(cookies: { get(name: string): string | undefined }, params: { characterId: string; messageId: string }, run: (userId: number, characterId: number, messageId: number) => Promise<Result>) {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}
	const characterId = parseInt(params.characterId);
	const messageId = parseInt(params.messageId);
	if (!Number.isFinite(characterId) || !Number.isFinite(messageId)) {
		return json({ error: 'Invalid text' }, { status: 400 });
	}
	try {
		const result = await run(parseInt(userId), characterId, messageId);
		if (!result) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to change text:', error);
		return json({ error: 'Failed to change text' }, { status: 500 });
	}
}

// PATCH - Edit a text ({ content })
export const PATCH: RequestHandler = async ({ cookies, params, request }) => {
	const body = await request.json().catch(() => ({}));
	const content = typeof body.content === 'string' ? body.content.trim() : '';
	if (!content) {
		return json({ error: 'Content is required' }, { status: 400 });
	}
	return handle(cookies, params, (userId, characterId, messageId) =>
		textService.editText(userId, characterId, messageId, content)
	);
};

// DELETE - Delete a text and everything after it
export const DELETE: RequestHandler = async ({ cookies, params }) =>
	handle(cookies, params, (userId, characterId, messageId) => textService.deleteFrom(userId, characterId, messageId));
