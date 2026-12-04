import { json, type RequestHandler } from '@sveltejs/kit';
import { sceneService } from '$lib/server/services/sceneService';
import { isImpersonateStyle } from '$lib/types/chat';

// POST /api/scenes/[conversationId]/impersonate - Write your next line for you.
//
// Conversation-keyed, like send (ported from Tenants). Returned for review:
// it fills the input, it's never sent, and it takes no time.
export const POST: RequestHandler = async ({ params, cookies, request }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	const conversationId = parseInt(params.conversationId!);
	if (isNaN(conversationId)) return json({ error: 'Invalid conversation ID' }, { status: 400 });

	const body = await request.json().catch(() => ({}));
	const style = body?.style ?? 'impersonate';
	if (!isImpersonateStyle(style)) {
		return json({ error: 'Invalid impersonation style' }, { status: 400 });
	}

	try {
		const content = await sceneService.impersonate(conversationId, parseInt(userId), style);
		if (content === null) return json({ error: 'Conversation not found' }, { status: 404 });
		return json({ content });
	} catch (error) {
		const status = (error as { status?: number }).status;
		if (status) return json({ error: (error as Error).message }, { status });
		console.error('Failed to impersonate:', error);
		return json({ error: 'Failed to impersonate' }, { status: 500 });
	}
};
