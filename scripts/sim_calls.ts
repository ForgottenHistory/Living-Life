/**
 * What following coin calls on Undertow (`src/lib/game/coinCalls.ts`) pays, by
 * the kind of caller and how early you hear it, against buying at random.
 *
 *   npx esbuild scripts/sim_calls.ts --bundle --platform=node --outfile=/tmp/sim_calls.cjs && node /tmp/sim_calls.cjs
 *
 * You can only look when the clock has moved, so it's played by the hour.
 */
import { CALLERS, TIE_LEVELS, callerKind, callsBy } from '../src/lib/game/coinCalls';
import { boardCoins, buyQuote, mcapAt, rugged, sellQuote, type Coin } from '../src/lib/game/memecoins';

const LIVES = 40;
const DAYS = 14;
const HOUR = 60;
/** You're not at the computer the minute it's said. */
const LATE = 30;

/** Sell `hours` later, or sooner at `take` times what went in, or down to `stop` of it. */
interface Plan {
	name: string;
	hours: number;
	take: number;
	stop: number;
}
const PLANS: Plan[] = [
	{ name: '1h', hours: 1, take: Infinity, stop: 0 },
	{ name: '4h', hours: 4, take: Infinity, stop: 0 },
	{ name: '12h', hours: 12, take: Infinity, stop: 0 },
	{ name: '2x or half', hours: 12, take: 2, stop: 0.5 },
	{ name: '5x or half', hours: 24, take: 5, stop: 0.5 }
];
const STAKES = [100, 1000];

/** Dollars back on `stake`, bought at `t`. */
function play(gameId: number, coin: Coin, t: number, stake: number, plan: Plan): number {
	const { tokens } = buyQuote(mcapAt(gameId, coin, t)!, stake);
	let back = 0;
	for (let h = 1; h <= plan.hours; h++) {
		back = sellQuote(mcapAt(gameId, coin, t + h * HOUR)!, tokens).dollars;
		if (back >= stake * plan.take || back <= stake * plan.stop) break;
	}
	return back;
}

const results = new Map<string, number[][]>();
function add(key: string, gameId: number, coin: Coin, t: number) {
	const rows = results.get(key) ?? [];
	results.set(key, rows);
	rows.push(PLANS.flatMap((plan) => STAKES.map((stake) => play(gameId, coin, t, stake, plan) / stake)));
}

const end = DAYS * 24 * HOUR;
for (let life = 1; life <= LIVES; life++) {
	for (const caller of CALLERS) {
		for (const call of callsBy(life, caller, 0, end)) {
			for (const level of TIE_LEVELS) add(`${callerKind(life, caller.handle)}, ${level.label}`, life, call.coin, call.at + level.heardAfter + LATE);
		}
	}
	for (let t = 600; t < end; t += 400) {
		const coins = boardCoins(life, t).filter((c) => t - c.launch >= 10 && t - c.launch <= 480 && !rugged(c, t));
		if (coins.length > 0) add('random young coin', life, coins[t % coins.length], t);
	}
}

console.log(['what'.padEnd(20), 'n', ...PLANS.flatMap((p) => STAKES.map((s) => `${p.name} $${s}`)), 'ahead at 4h'].join(' | '));
for (const [key, rows] of [...results].sort()) {
	const mean = (i: number) => rows.reduce((sum, r) => sum + r[i], 0) / rows.length - 1;
	const ahead = rows.filter((r) => r[STAKES.length] > 1).length / rows.length;
	console.log([key.padEnd(20), rows.length, ...rows[0].map((_, i) => `${(mean(i) * 100).toFixed(0)}%`), `${(ahead * 100).toFixed(0)}%`].join(' | '));
}
