import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';

// /api/scenes/[conversationId]/world - The World panel (ported from Tenants).
// GET reads the stored state; POST writes it afresh from the conversation.
// Conversation-keyed like the rest of the scene API. Neither takes time.

function parseId(raw: string | undefined): number | null {
	const id = parseInt(raw ?? '');
	return isNaN(id) ? null : id;
}

export const GET: RequestHandler = async ({ params, cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });
	const conversationId = parseId(params.conversationId);
	if (conversationId === null) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	try {
		const worldState = await sceneService.getWorld(conversationId, parseInt(userId));
		if (worldState === undefined) return json({ error: 'Conversation not found' }, { status: 404 });
		return json({ worldState });
	} catch (error) {
		console.error('Failed to get world state:', error);
		return json({ error: 'Failed to get world state' }, { status: 500 });
	}
};

export const POST: RequestHandler = async ({ params, cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });
	const conversationId = parseId(params.conversationId);
	if (conversationId === null) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	try {
		const worldState = await sceneService.refreshWorld(conversationId, parseInt(userId));
		if (worldState === null) return json({ error: 'Conversation not found' }, { status: 404 });
		return json({ worldState });
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to generate world state:', error);
		return json({ error: 'Failed to generate world state' }, { status: 500 });
	}
};
