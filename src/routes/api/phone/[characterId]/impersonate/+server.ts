import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';
import { isImpersonateStyle } from '$lib/types/chat';

// POST /api/phone/[characterId]/impersonate - Write your next text for you
// ({ style }). Returned for review: it fills the input, it's never sent, and
// it takes no time.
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
	const style = body?.style ?? 'impersonate';
	if (!isImpersonateStyle(style)) {
		return json({ error: 'Invalid impersonation style' }, { status: 400 });
	}

	try {
		const content = await textService.impersonate(parseInt(userId), characterId, style);
		if (content === null) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json({ content });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to impersonate:', error);
		return json({ error: 'Failed to impersonate' }, { status: 500 });
	}
};
