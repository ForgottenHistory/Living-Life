import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { hackService } from '$lib/server/services/hackService';
import type { Cell, HackStep, Wave } from '$lib/game/hacking';

const isCell = (c: unknown): c is Cell => Array.isArray(c) && c.length === 2 && c.every((n) => Number.isInteger(n));
const isWave = (w: unknown): w is Wave =>
	typeof w === 'object' && w !== null && (['freq', 'amp', 'phase'] as const).every((k) => Number.isFinite((w as Record<string, unknown>)[k]));

/** The step in a request's body, or null when it isn't one. */
function parseStep(body: Record<string, unknown>): HackStep | null {
	switch (body.do) {
		case 'connect':
			return typeof body.node === 'string' ? { do: 'connect', node: body.node } : null;
		case 'breach':
			return Array.isArray(body.path) && body.path.every(isCell) ? { do: 'breach', path: body.path } : null;
		case 'guess':
			return typeof body.word === 'string' ? { do: 'guess', word: body.word } : null;
		case 'tune':
			return isWave(body.wave) ? { do: 'tune', wave: body.wave } : null;
		case 'kill':
			return typeof body.pid === 'number' ? { do: 'kill', pid: body.pid } : null;
		case 'grab':
			return typeof body.file === 'string' ? { do: 'grab', file: body.file } : null;
		case 'siphon':
			return typeof body.share === 'number' ? { do: 'siphon', share: body.share } : null;
		case 'back':
		case 'zeroday':
		case 'smoke':
		case 'wipe':
		case 'leech':
		case 'job':
			return { do: body.do };
		default:
			return null;
	}
}

// POST /api/games/[gameId]/computer/hack/step - One thing you do while connected (a HackStep, hacking.ts)
export const POST = gameAction('run the command', async ({ gameId, userId, body }) => {
	const step = parseStep(body);
	if (!step) throw new GameActionError('Not a command', 400);
	return hackService.step(gameId, userId, step);
});
