import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';
import { isSceneAction, type ItemContext } from '$lib/types/chat';

// POST /api/scenes/[conversationId]/action - A scene action ({ type, item? }):
// the narrator describes something. Ported from Tenants' /api/scene-action,
// made conversation-keyed like the rest of the scene API. Takes no time.
// The narration arrives over the socket and in the reply.
export const POST: RequestHandler = async ({ params, cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	const conversationId = parseInt(params.conversationId!);
	if (isNaN(conversationId)) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	const body = await request.json().catch(() => ({}));
	if (!isSceneAction(body?.type)) return json({ error: 'Invalid scene action' }, { status: 400 });

	let item: ItemContext | undefined;
	if (body.item !== undefined) {
		const { owner, itemName, itemDescription } = body.item ?? {};
		if (typeof owner !== 'string' || typeof itemName !== 'string' || typeof itemDescription !== 'string') {
			return json({ error: 'Invalid item' }, { status: 400 });
		}
		item = { owner, itemName, itemDescription };
	}

	try {
		const message = await sceneService.sceneAction(conversationId, parseInt(userId), body.type, item);
		if (!message) return json({ error: 'Conversation not found' }, { status: 404 });
		return json({ message });
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to run scene action:', error);
		return json({ error: 'Failed to run scene action' }, { status: 500 });
	}
};
