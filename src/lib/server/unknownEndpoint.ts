import { json, type RequestHandler } from '@sveltejs/kit';
import { GameActionError } from './services/gameActionError';

/**
 * An endpoint on a thread with an unknown number (`/api/phone/unknown/[threadId]/…`):
 * checks the cookie and the id, reads the JSON body, runs `run`, and turns a
 * `GameActionError` into its status (as `gameAction` does for a life).
 */
export function unknownAction(
	what: string,
	run: (args: { userId: number; threadId: number; body: Record<string, unknown> }) => Promise<unknown>
): RequestHandler {
	return async ({ cookies, params, request }) => {
		const userId = cookies.get('userId');
		if (!userId) return json({ error: 'Unauthorized' }, { status: 401 });
		const threadId = parseInt(params.threadId ?? '');
		if (!Number.isFinite(threadId)) return json({ error: 'Invalid thread id' }, { status: 400 });
		const body = request.method === 'GET' ? {} : (((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>);
		try {
			return json(await run({ userId: parseInt(userId), threadId, body }));
		} catch (error) {
			if (error instanceof GameActionError) return json({ error: error.message }, { status: error.status });
			console.error(`Failed to ${what}:`, error);
			return json({ error: `Failed to ${what}` }, { status: 500 });
		}
	};
}
