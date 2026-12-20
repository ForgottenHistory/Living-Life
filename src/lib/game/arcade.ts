/**
 * The arcade on the home computer: five small games, each with a weekly
 * leaderboard. Shared by client and server; `arcadeService` runs it.
 *
 * - **Played in the browser**, scored there; the server only checks the score
 *   is a whole number and records it (single-player, like the mini games).
 * - **Time passes as you play**: a real minute is a game minute. The server
 *   stamps when a round starts and spends what passed when it ends (the
 *   browser never sends a time), at least a minute a round.
 * - **Weekly boards**: your best round of the week against a field of rivals.
 *   The rivals are computed, not stored (seeded on the life, week and game),
 *   and post their scores through the week, so a board fills up as it goes.
 * - **The prize**: top a board when the week ends (Sunday into Monday) and
 *   ARCADE_WEEKLY_PRIZE is paid, once per board.
 */
import { seeded } from './news';
import { DAYS_PER_WEEK } from './clock';

export type ArcadeId = 'merge' | 'blocks' | 'snake' | 'bricks' | 'runner';

export interface ArcadeGame {
	id: ArcadeId;
	title: string;
	/** One line on what it is. */
	pitch: string;
	/** How to play, shown before a round. */
	howTo: string;
	/** What the score counts ("points", "metres"). */
	unit: string;
	/** The card's colour: an `--arcade-*` custom property. */
	tint: string;
	/** Where rivals' weekly bests fall: most near `low`, a few near `high`. */
	rivals: { low: number; high: number };
	/** Rivals' scores are multiples of this, like real ones. */
	step: number;
}

export const ARCADE_GAMES: readonly ArcadeGame[] = [
	{
		id: 'merge',
		title: 'Orchard Drop',
		pitch: 'Drop fruit into the jar. Two the same merge into something bigger.',
		howTo: 'Move with the mouse or ←/→, drop with a click or Space. Don\'t let the jar overflow past the line.',
		unit: 'points',
		tint: '--arcade-pink',
		rivals: { low: 150, high: 1600 },
		step: 1
	},
	{
		id: 'blocks',
		title: 'Stackfall',
		pitch: 'Falling blocks. Fill a row to clear it, and don\'t reach the top.',
		howTo: '←/→ move, ↑ or X rotates, ↓ drops faster, Space drops at once. More rows at a time score more.',
		unit: 'points',
		tint: '--arcade-cyan',
		rivals: { low: 800, high: 9000 },
		step: 10
	},
	{
		id: 'snake',
		title: 'Coil',
		pitch: 'A hungry snake that gets longer and faster with every bite.',
		howTo: 'Steer with the arrow keys or WASD. Don\'t hit the walls or yourself.',
		unit: 'points',
		tint: '--arcade-lime',
		rivals: { low: 30, high: 350 },
		step: 10
	},
	{
		id: 'bricks',
		title: 'Brickbreak',
		pitch: 'Bounce the ball off your paddle and break every brick.',
		howTo: 'Move with the mouse or ←/→, launch with a click or Space. Three balls a round.',
		unit: 'points',
		tint: '--arcade-orange',
		rivals: { low: 200, high: 3200 },
		step: 10
	},
	{
		id: 'runner',
		title: 'Rooftop Run',
		pitch: 'Run the rooftops at night. Jump the gaps and the crates.',
		howTo: 'Jump with Space, ↑ or a click; hold it to jump higher. It gets faster the further you go.',
		unit: 'metres',
		tint: '--arcade-purple',
		rivals: { low: 150, high: 1200 },
		step: 1
	}
];

/** Game minutes per real minute of play. */
export const ARCADE_TIME_SCALE = 1;

/** The game minutes a round played for `ms` of real time takes: at least one. */
export function arcadeMinutes(ms: number): number {
	return Math.max(1, Math.round((Math.max(0, ms) / 60000) * ARCADE_TIME_SCALE));
}

/** Paid for each board you top when the week ends. */
export const ARCADE_WEEKLY_PRIZE = 150;

/** Rivals on each board. */
export const ARCADE_RIVALS = 8;

const HANDLES = [
	'pixelpanda', 'n0va', 'mintcondition', 'grumpyfox', 'lagwizard', 'saltydog', 'kiwi_kat', 'zeroCool',
	'bluemoth', 'turbonan', 'sk8rboi', 'honeybadger', 'moonpie', 'glitchgirl', 'darkroast', 'tinytitan',
	'quokka99', 'retrorex', 'velvetfog', 'boop', 'captainjelly', 'nightowl', 'spicymayo', 'frostbyte',
	'lemonzest', 'ghostpepper', 'wombat', 'starfruit', 'pocketrocket', 'mr_noodle', 'jinx', 'disco_stu'
] as const;

export function getArcadeGame(id: string | null | undefined): ArcadeGame | null {
	return ARCADE_GAMES.find((g) => g.id === id) ?? null;
}

/** A score from a request: a whole number of 0 or more, or null if it isn't one. */
export function parseArcadeScore(value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
	return Math.floor(value);
}

export interface BoardEntry {
	name: string;
	score: number;
	/** Day of the week it's posted on (1 = Monday) and the hour. */
	postDay: number;
	postHour: number;
	you?: boolean;
}

/** Every rival on a board this week, best first, whether posted yet or not. */
export function rivalField(gameId: number, week: number, arcadeId: ArcadeId): BoardEntry[] {
	const game = getArcadeGame(arcadeId)!;
	const rand = seeded(gameId, 'arcade', week, arcadeId);
	const pool = [...HANDLES];
	const field: BoardEntry[] = [];
	for (let i = 0; i < ARCADE_RIVALS && pool.length > 0; i++) {
		const name = pool.splice(Math.floor(rand() * pool.length), 1)[0];
		const raw = game.rivals.low + (game.rivals.high - game.rivals.low) * rand() ** 2;
		field.push({
			name,
			score: Math.round(raw / game.step) * game.step,
			postDay: 1 + Math.floor(rand() * DAYS_PER_WEEK),
			postHour: Math.floor(rand() * 24)
		});
	}
	return field.sort((a, b) => b.score - a.score);
}

/** The best rival score on a board once the week is over: what you have to beat. */
export function rivalTop(gameId: number, week: number, arcadeId: ArcadeId): number {
	return rivalField(gameId, week, arcadeId)[0]?.score ?? 0;
}

/**
 * The board as it stands on this day and hour of the week (1 = Monday): the
 * rivals who have posted, and you with your best this week if you've played.
 */
export function boardNow(
	gameId: number,
	week: number,
	arcadeId: ArcadeId,
	dayOfWeek: number,
	hour: number,
	yourBest: number | null
): BoardEntry[] {
	const posted = rivalField(gameId, week, arcadeId).filter(
		(r) => r.postDay < dayOfWeek || (r.postDay === dayOfWeek && r.postHour <= hour)
	);
	if (yourBest !== null) posted.push({ name: 'You', score: yourBest, postDay: dayOfWeek, postHour: hour, you: true });
	// Ties go to whoever was there first, so you have to beat a score, not match it
	return posted.sort((a, b) => b.score - a.score || (a.you ? 1 : b.you ? -1 : 0));
}

/** Your best beats every rival's: the week's prize, if it holds until Monday. */
export function topsBoard(gameId: number, week: number, arcadeId: ArcadeId, best: number): boolean {
	return best > rivalTop(gameId, week, arcadeId);
}
