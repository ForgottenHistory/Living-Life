/**
 * Coin calls: the people on Undertow trade meme coins too, and say which.
 * Every call is about a real coin on Hopium (`memecoins.ts`) and is shown on
 * Undertow's Coins tab. Shared by client and server; pure.
 *
 * - **Who's worth listening to is for you to find out.** Each life deals the
 *   callers a hidden kind (`callerKind`): a few are sharp, most follow the
 *   crowd, and some are selling you their own bag. Their record is public, and
 *   it's the only tell.
 * - **Friends hear first.** A call goes out to people the caller trusts, then
 *   to people they know, then to everyone (`heardAfter`), when it has often
 *   run already. Trust comes from working for them and buying from them
 *   (`undertow_ties`, `tieLevel`).
 * - **A call is never a sure thing**, and nobody says when to sell. What
 *   following them pays is checked by `scripts/sim_calls.ts`.
 *
 * Calls are computed from the life and the clock, never stored, like the coins.
 */
import { MINUTES_PER_DAY, MINUTES_PER_HOUR } from './clock';
import { boardCoins, mcapAt, rugged, type Coin, type Fate } from './memecoins';
import { seeded } from './stocks';

export interface Caller {
	/** A handle you know from Undertow: somebody who hires or sells there. */
	handle: string;
	about: string;
	/** What they write with a call. `{t}` is the ticker. */
	lines: readonly string[];
}

export const CALLERS: readonly Caller[] = [
	{ handle: 'moth', about: 'Hires on Undertow', lines: ['{t}. drawn to it. do not ask', '{t} is very bright right now', 'I flew into {t}. see you in there'] },
	{ handle: 'lighthouse', about: 'Hires on Undertow', lines: ['{t} on the horizon', 'steer towards {t}. mind the rocks', 'I have watched a lot of ships. {t} floats'] },
	{ handle: 'red_umbrella', about: 'Hires on Undertow', lines: ['cried at the {t} chart. bought it', '{t} has kind eyes', 'the dev of {t} seems lonely. I am in'] },
	{ handle: 'quietly', about: 'Hires on Undertow', lines: ['{t}.', 'psst. {t}', 'saying this once. {t}'] },
	{ handle: 'conductor', about: 'Sells Nightrail', lines: ['now departing: {t}. mind the gap', '{t}, calling at all stations', 'my mum bought {t}. she says hello'] },
	{ handle: 'terrys_friend', about: 'Sells Smoke', lines: ['put Terry in {t}. he does not know yet', '{t}. if it goes wrong it was Terry', 'Terry would want you to have {t}'] },
	{ handle: 'pondlife', about: 'Sells Leeches', lines: ['Gary likes {t}', 'something is moving in {t}', '{t} is damp in a good way'] },
	{ handle: 'old_marrow', about: 'Sells Skeleton', lines: ['in my day we had tulips. {t}', '{t}. good bones', 'bought {t}. my doctor said no'] }
];
export const getCaller = (handle: string) => CALLERS.find((c) => c.handle === handle) ?? null;

/** What a caller is, hidden from you. Dealt out once a life, one card each. */
export type CallerKind = 'sharp' | 'crowd' | 'seller';
const DECK: readonly CallerKind[] = ['sharp', 'sharp', 'crowd', 'crowd', 'crowd', 'crowd', 'seller', 'seller'];

export function callerKind(gameId: number, handle: string): CallerKind {
	const order = CALLERS.map((c) => ({ handle: c.handle, at: seeded(gameId, 'caller', c.handle) })).sort((a, b) => a.at - b.at);
	return DECK[order.findIndex((o) => o.handle === handle)] ?? 'crowd';
}

// ── How well they know you ──

/** From how many points, and how many minutes after their friends you hear a call. */
export const TIE_LEVELS = [
	{ label: 'Stranger', min: 0, heardAfter: 180 },
	{ label: 'Knows you', min: 2, heardAfter: 60 },
	{ label: 'Trusts you', min: 6, heardAfter: 0 }
] as const;
/** What a job done for them is worth, and something bought from them (once a day). */
export const TIE_JOB = 2;
export const TIE_BUY = 1;
/** Taking a job from them and never doing it. */
export const TIE_LET_DOWN = -2;

export const tieLevel = (points: number) => Math.max(0, TIE_LEVELS.filter((l) => points >= l.min).length - 1);

// ── The calls ──

/** Each caller says something about once in this many minutes... */
const CALL_EVERY = MINUTES_PER_DAY / 2;
/** ...if they have anything to say. */
const CALL_CHANCE = 0.7;
/** How often a sharp one spots a coin with its run still ahead, and a seller has a bag to get rid of. */
const SHARP_EYE = 0.45;
const SELLER_BAG = 0.7;
/** How often a coin with a big future is on nobody's lips. */
const UNNOTICED: Partial<Record<Fate, number>> = { ascend: 0.6, legend: 1 };
/** The coins they talk about: past their first minutes, and not yet old. */
const YOUNGEST = 10;
const OLDEST = 8 * MINUTES_PER_HOUR;

export interface CoinCall {
	id: string;
	caller: string;
	coin: Coin;
	line: string;
	/** Hopium minute they said it to their friends. */
	at: number;
	/** The market cap then. */
	mcap: number;
}

/** The age a coin is at its highest, on its shape. */
const peakAge = (coin: Coin) => coin.keys.reduce((best, key) => (key[1] > best[1] ? key : best))[0];

function callIn(gameId: number, caller: Caller, slot: number, cityName: string): CoinCall | null {
	const r = (n: number) => seeded(gameId, 'call', caller.handle, slot, n);
	if (slot < 0 || r(0) >= CALL_CHANCE) return null;
	const at = Math.floor((slot + r(1)) * CALL_EVERY);
	const age = (c: Coin) => at - c.launch;
	// Something that's still above where it started. Most of the big ones, nobody sees coming: calling them all would pay for every bad call
	const coins = boardCoins(gameId, at, cityName).filter((c) => seeded(gameId, 'unnoticed', c.id) >= (UNNOTICED[c.fate] ?? 0) && age(c) >= YOUNGEST && age(c) <= OLDEST && !rugged(c, at) && (mcapAt(gameId, c, at) ?? 0) >= c.startMcap);
	const kind = callerKind(gameId, caller.handle);
	let picks: Coin[] = [];
	if (kind === 'sharp' && r(2) < SHARP_EYE) {
		picks = coins.filter((c) => c.fate === 'pump' && peakAge(c) > age(c) + MINUTES_PER_HOUR);
	} else if (kind === 'seller' && r(2) < SELLER_BAG) {
		picks = coins.filter((c) => peakAge(c) <= age(c) + MINUTES_PER_HOUR && age(c) < c.endAge);
	}
	const from = picks.length > 0 ? picks : coins;
	if (from.length === 0) return null;
	const coin = from[Math.floor(r(3) * from.length)];
	return {
		id: `${caller.handle}:${slot}`,
		caller: caller.handle,
		coin,
		line: caller.lines[Math.floor(r(4) * caller.lines.length)].replaceAll('{t}', `$${coin.ticker}`),
		at,
		mcap: mcapAt(gameId, coin, at) ?? coin.startMcap
	};
}

/** How far back their record goes, and how long a call runs before it counts, in minutes. */
export const RECORD_MINUTES = 10 * MINUTES_PER_DAY;
export const SETTLES_AFTER = MINUTES_PER_DAY;
/** Calls stay on the list this long. */
export const CALL_LISTED = MINUTES_PER_DAY / 2;

/** How a call turned out, as multiples of the price when it was made: the best hour of the day after, and at the end of it. */
export function callResult(gameId: number, call: CoinCall): { best: number; after: number } {
	const times = (t: number) => (mcapAt(gameId, call.coin, t) ?? 0) / call.mcap;
	let best = 0;
	for (let t = call.at; t <= call.at + SETTLES_AFTER; t += MINUTES_PER_HOUR) best = Math.max(best, times(t));
	return { best, after: times(call.at + SETTLES_AFTER) };
}

/** What a caller said between two Hopium minutes, newest first. */
export function callsBy(gameId: number, caller: Caller, from: number, to: number, cityName = ''): CoinCall[] {
	const out: CoinCall[] = [];
	for (let slot = Math.floor(to / CALL_EVERY); slot >= Math.max(0, Math.floor(from / CALL_EVERY)); slot--) {
		const call = callIn(gameId, caller, slot, cityName);
		if (call && call.at >= from && call.at <= to) out.push(call);
	}
	return out;
}

/** What the callers have said about a coin that everybody has heard, as replies under it. */
export function publicCalls(gameId: number, coin: Coin, now: number, cityName = ''): { t: number; who: string; text: string }[] {
	const late = TIE_LEVELS[0].heardAfter;
	const until = Math.min(now - late, coin.launch + OLDEST);
	return CALLERS.flatMap((caller) => callsBy(gameId, caller, coin.launch, until, cityName))
		.filter((call) => call.coin.id === coin.id)
		.map((call) => ({ t: call.at + late, who: call.caller, text: call.line }));
}
