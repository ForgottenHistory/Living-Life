import { json, type RequestHandler } from '@sveltejs/kit';
import { GameActionError } from './services/gameActionError';

/**
 * A POST endpoint on a life (`/api/games/[gameId]/...`): checks the cookie and
 * the id, reads the JSON body (`{}` when there is none), runs `run`, and turns
 * a `GameActionError` into its status. `run` returns null for "no such game".
 * New game actions use this rather than repeating the boilerplate.
 */
export function gameAction(
	what: string,
	run: (args: { gameId: number; userId: number; body: Record<string, unknown> }) => Promise<unknown | null>
): RequestHandler {
	return async ({ cookies, params, request }) => {
		const userId = cookies.get('userId');
		if (!userId) return json({ error: 'Unauthorized' }, { status: 401 });
		const gameId = parseInt(params.gameId ?? '');
		if (!Number.isFinite(gameId)) return json({ error: 'Invalid game id' }, { status: 400 });
		const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
		try {
			const result = await run({ gameId, userId: parseInt(userId), body });
			if (result === null) return json({ error: 'Game not found' }, { status: 404 });
			return json(result);
		} catch (error) {
			if (error instanceof GameActionError) {
				return json({ error: error.message }, { status: error.status });
			}
			console.error(`Failed to ${what}:`, error);
			return json({ error: `Failed to ${what}` }, { status: 500 });
		}
	};
}
