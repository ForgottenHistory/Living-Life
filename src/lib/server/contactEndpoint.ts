import { json, type RequestHandler } from '@sveltejs/kit';
import type { Game } from './db/schema';
import { GameActionError } from './services/gameActionError';
import { gameService } from './services/gameService';

/**
 * An endpoint on someone in your phone (`/api/phone/[characterId]/…`) in the
 * active life: checks the cookie and the id, runs `run`, and turns a
 * `GameActionError` into its status (as `unknownAction` does for a number).
 * Answers `{ ok: true }`.
 */
export function contactAction(
	what: string,
	run: (args: { game: Game; userId: number; characterId: number }) => Promise<void>
): RequestHandler {
	return async ({ cookies, params }) => {
		const userId = cookies.get('userId');
		if (!userId) return json({ error: 'Unauthorized' }, { status: 401 });
		const characterId = parseInt(params.characterId ?? '');
		if (!Number.isFinite(characterId)) return json({ error: 'Invalid contact' }, { status: 400 });
		try {
			const game = await gameService.getActiveGame(parseInt(userId));
			if (!game) return json({ error: 'No active life' }, { status: 404 });
			await run({ game, userId: parseInt(userId), characterId });
			return json({ ok: true });
		} catch (error) {
			if (error instanceof GameActionError) return json({ error: error.message }, { status: error.status });
			console.error(`Failed to ${what}:`, error);
			return json({ error: `Failed to ${what}` }, { status: 500 });
		}
	};
}
