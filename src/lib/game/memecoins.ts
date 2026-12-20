/**
 * Hopium: the meme coin launchpad on your phone. A new coin launches every
 * few in-game minutes; most rug or fizzle, a few pump, fewer still ascend off
 * the bonding curve, and once in a long while one goes to the moon. Shared by
 * client and server; pure.
 *
 * **Coins and prices are computed, never stored**, as with stocks: every
 * launch slot is a hash of (game id, slot), and so is everything about the
 * coin in it: its name, its fate, and the shape its chart follows. A price
 * is that shape plus value noise at the minute asked for, so any minute's
 * price can be worked out directly, without walking the history.
 *
 * Time here is the **Hopium minute**: minutes since HOPIUM_HISTORY_DAYS before
 * day 1, 00:00 (`hopiumMinute`), so a new life already has a board.
 */
import { MINUTES_PER_DAY } from './clock';
import { absMinutes } from './jobs';
import { seeded } from './stocks';

/** The launchpad was running before your life began. */
export const HOPIUM_HISTORY_DAYS = 3;

/** One launch slot every this many minutes... */
export const LAUNCH_SLOT_MINUTES = 15;
/** ...and the chance a coin launches in it. */
export const LAUNCH_CHANCE = 0.7;

/** Every coin mints the same supply, as on any launchpad. */
export const TOKEN_SUPPLY = 1_000_000_000;

/** A coin leaves the bonding curve (ascends) at this market cap. */
export const ASCEND_MCAP = 100_000;

/**
 * The pool's dollar side as a share of the market cap. A trade against it
 * moves its own fill price (`buyQuote` / `sellQuote`, constant product), so a
 * big bag can't get in or out of a tiny coin at the chart's price.
 */
export const LIQUIDITY_SHARE = 0.3;

/** The launchpad's cut of every buy and every sale. */
export const HOPIUM_FEE_RATE = 0.01;

/** A sale whose profit or loss is at least this goes into the feed. */
export const HOPIUM_FEED_THRESHOLD = 250;

/** What the board lists: the newest launches, and the hottest coins still alive. */
export const BOARD_SIZE = 30;

/** Hours a coin stays on the board after its story is over. */
export const AFTERLIFE_HOURS = 6;

export type Fate = 'rug' | 'fizzle' | 'pump' | 'ascend' | 'legend';

/** How often each fate comes up, in order. */
export const FATE_WEIGHTS: readonly [Fate, number][] = [
	['rug', 0.38],
	['fizzle', 0.31],
	['pump', 0.2],
	['ascend', 0.09],
	['legend', 0.02]
];

export interface Coin {
	/** The launch slot: also its id, stored on your bags. */
	id: number;
	/** Hopium minute it launched. */
	launch: number;
	name: string;
	ticker: string;
	emoji: string;
	blurb: string;
	/** Who launched it (a handle). */
	dev: string;
	/** Share of the supply the dev kept. A big one is a tell. */
	devShare: number;
	/** Hidden: how its story goes. */
	fate: Fate;
	/** Market cap at launch. */
	startMcap: number;
	/** The chart's shape: (age in minutes, log multiple of startMcap), in age order. */
	keys: [number, number][];
	/** Age it ascended off the curve at, or null if it never does. */
	ascendAge: number | null;
	/** Age the dev dumped their bag at (rugs only). */
	rugAge: number | null;
	/** Age its story is over: from here it only drifts. */
	endAge: number;
}

/** Minutes since the launchpad's history began. */
export function hopiumMinute(day: number, hour: number, minute: number): number {
	return absMinutes(day, hour, minute) + HOPIUM_HISTORY_DAYS * MINUTES_PER_DAY;
}

/** Day, hour and minute of a Hopium minute (days before day 1 are 0 and below). */
export function fromHopiumMinute(t: number): { day: number; hour: number; minute: number } {
	const abs = t - HOPIUM_HISTORY_DAYS * MINUTES_PER_DAY;
	const day = Math.floor(abs / MINUTES_PER_DAY) + 1;
	const inDay = abs - (day - 1) * MINUTES_PER_DAY;
	return { day, hour: Math.floor(inDay / 60), minute: inDay % 60 };
}

// --- Names and words ---------------------------------------------------------

const CRITTERS: readonly [string, string][] = [
	['Frog', '🐸'],
	['Dog', '🐕'],
	['Cat', '🐈'],
	['Hamster', '🐹'],
	['Pigeon', '🐦'],
	['Goose', '🪿'],
	['Raccoon', '🦝'],
	['Shrimp', '🦐'],
	['Monkey', '🐒'],
	['Penguin', '🐧'],
	['Snail', '🐌'],
	['Duck', '🦆'],
	['Rat', '🐀'],
	['Worm', '🪱'],
	['Crab', '🦀'],
	['Otter', '🦦'],
	['Sloth', '🦥'],
	['Bear', '🐻'],
	['Whale', '🐋'],
	['Goat', '🐐'],
	['Seal', '🦭'],
	['Rock', '🪨'],
	['Banana', '🍌'],
	['Noodle', '🍜'],
	['Latte', '☕'],
	['Brick', '🧱'],
	['Sock', '🧦'],
	['Bean', '🫘'],
	['Potato', '🥔'],
	['Egg', '🥚'],
	['Chair', '🪑'],
	['Cone', '🚧'],
	['Kebab', '🥙'],
	['Pickle', '🥒'],
	['Toaster', '🍞'],
	['Ghost', '👻'],
	['Alien', '👽'],
	['Clown', '🤡'],
	['Wizard', '🧙'],
	['Skull', '💀']
];

const ADJECTIVES = [
	'Baby', 'Based', 'Giga', 'Sad', 'Turbo', 'Wet', 'Sigma', 'Smol', 'Mega', 'Angry', 'Sleepy', 'Chonky', 'Tiny',
	'Rich', 'Broke', 'Feral', 'Cursed', 'Unemployed', 'Divorced', 'Haunted', 'Crying', 'Hungover', 'Chill', 'Space',
	'Lord', 'Captain', 'Doctor', 'Ninja', 'Golden', 'Diamond', 'Retired', 'Confused', 'Moist', 'Spicy'
];

const SUFFIXES = ['Inu', 'Coin', 'Cash', 'Token', 'AI', '2.0', 'Classic', 'Moon', 'Gold', 'X', 'Mania', 'DAO', 'Pro', 'Max'];

const THINGS = ['Car', 'Suit', 'Bucket', 'Hoodie', 'Lambo', 'Trenchcoat', 'Hat', 'Box', 'Tuxedo', 'Bathtub', 'Shopping Cart'];

const BLURBS = [
	'no roadmap. no utility. just {noun}.',
	'dev is doxxed (his mum knows who he is)',
	'1B supply. LP burned. trust me bro.',
	'community takeover. the old dev ran off with the {thing}.',
	'this is not financial advice. this is {a noun}.',
	'{noun}s are the future. you heard it here first.',
	'made this on my lunch break at the office tower',
	'we are all {noun} now',
	'sending it to {city} city hall',
	'100x or I sleep in the park',
	'the first {noun} on the blockchain. probably.',
	'my therapist said I need a hobby',
	'every {noun} deserves a chance',
	'backed by nothing. fuelled by hopium.',
	'if this hits $1M I will get a {noun} tattoo',
	'the {noun} that ate {city}',
	'no team. no plan. no brakes.',
	'launched from the back of the Low Light. vibes only.',
	'whitepaper coming soon (never)',
	'just a {noun} trying to make it in {city}'
];

const HANDLE_START = ['moon', 'ape', 'degen', 'wagmi', 'frog', 'chad', 'gm', 'pump', 'jeet', 'bag', 'whale', 'anon', 'lambo', 'hodl', 'rekt', 'send'];
const HANDLE_END = ['dad', 'boy', 'lord', 'king', 'maxi', 'enjoyer', 'guy', 'nator', 'bro', 'fren', 'god', 'lad'];
const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function pick<T>(list: readonly T[], u: number): T {
	return list[Math.min(list.length - 1, Math.floor(u * list.length))];
}

/** A trader's handle: a wallet stub ("7xKq") or a name ("degenlord69"). */
export function handle(...key: (string | number)[]): string {
	const r = (n: number) => seeded('handle', ...key, n);
	if (r(0) < 0.45) {
		let out = '';
		for (let i = 0; i < 4; i++) out += BASE58[Math.floor(r(i + 1) * BASE58.length)];
		return out;
	}
	const num = r(7) < 0.5 ? '' : pick(['69', '420', '777', '1337', '88', '9000', '2', '7'], r(8));
	return `${pick(HANDLE_START, r(5))}${pick(HANDLE_END, r(6))}${num}`;
}

function letters(word: string): string {
	return word.replace(/[^A-Za-z]/g, '').toUpperCase();
}

/** Name, ticker, emoji and blurb for a coin. */
function naming(r: (n: number) => number, cityName: string) {
	const [noun, emoji] = pick(CRITTERS, r(10));
	const adj = pick(ADJECTIVES, r(11));
	const thing = pick(THINGS, r(12));
	const city = cityName.trim() || 'the city';
	const style = r(13);
	let name: string;
	let ticker: string;
	if (style < 0.35) {
		name = `${adj} ${noun}`;
		ticker = letters(adj).slice(0, r(14) < 0.5 ? 1 : 2) + letters(noun).slice(0, 4);
	} else if (style < 0.6) {
		const suffix = pick(SUFFIXES, r(15));
		name = `${noun} ${suffix}`;
		ticker = letters(noun).slice(0, 4) + (letters(suffix).slice(0, 1) || '');
	} else if (style < 0.75) {
		name = `${noun} In A ${thing}`;
		ticker = (noun[0] + 'IA' + thing[0]).toUpperCase();
	} else if (style < 0.85) {
		name = `Justice For ${noun}`;
		ticker = 'JF' + letters(noun).slice(0, 3);
	} else if (style < 0.93) {
		name = `${city} ${noun}`;
		ticker = letters(city).slice(0, 2) + letters(noun).slice(0, 3);
	} else {
		name = `${letters(noun)}`;
		ticker = letters(noun).slice(0, 5);
	}
	const lower = noun.toLowerCase();
	const blurb = pick(BLURBS, r(16))
		.replaceAll('{a noun}', `${/^[aeiou]/.test(lower) ? 'an' : 'a'} ${lower}`)
		.replaceAll('{noun}', noun.toLowerCase())
		.replaceAll('{thing}', thing.toLowerCase())
		.replaceAll('{city}', city);
	return { name, ticker, emoji, blurb };
}

// --- Fates and shapes --------------------------------------------------------

function fateFor(u: number): Fate {
	let total = 0;
	for (const [fate, weight] of FATE_WEIGHTS) {
		total += weight;
		if (u < total) return fate;
	}
	return 'fizzle';
}

const ln = Math.log;

/**
 * The keypoints a coin's chart follows, by fate. Ages in minutes, levels as
 * log multiples of the launch market cap. Noise goes on top (`mcapAt`).
 */
function shapeFor(fate: Fate, r: (n: number) => number): { keys: [number, number][]; rugAge: number | null } {
	const between = (lo: number, hi: number, n: number) => lo + (hi - lo) * r(n);
	switch (fate) {
		case 'rug': {
			// A believable little run, then the dev sells everything in one go
			const peakAge = between(15, 170, 20);
			const peak = ln(between(1.4, 7, 21));
			const rugAge = peakAge + between(5, 70, 22);
			const after = peak + ln(between(0.01, 0.05, 23));
			return {
				keys: [
					[0, 0],
					[peakAge * 0.5, peak * between(0.4, 0.9, 24)],
					[peakAge, peak],
					[rugAge - 1, peak - between(0, 0.3, 25)],
					[rugAge, after],
					[rugAge + between(180, 480, 26), after - ln(between(2, 6, 27))]
				],
				rugAge
			};
		}
		case 'fizzle': {
			const peakAge = between(8, 70, 20);
			const peak = ln(between(1.05, 2.4, 21));
			const deadAge = peakAge + between(180, 720, 22);
			return {
				keys: [
					[0, 0],
					[peakAge, peak],
					[peakAge + (deadAge - peakAge) * 0.3, peak + ln(between(0.3, 0.7, 23))],
					[deadAge, ln(between(0.02, 0.12, 24))]
				],
				rugAge: null
			};
		}
		case 'pump': {
			// Up in a couple of legs, one shakeout, then the dump
			const peakAge = between(60, 360, 20);
			const peak = ln(between(4, 18, 21));
			const dumpAge = peakAge + between(120, 480, 22);
			const leg = peak * between(0.35, 0.6, 23);
			return {
				keys: [
					[0, 0],
					[peakAge * 0.35, leg],
					[peakAge * 0.5, leg - between(0.2, 0.6, 24)],
					[peakAge, peak],
					[peakAge + between(10, 40, 25), peak - between(0.1, 0.4, 26)],
					[dumpAge, peak + ln(between(0.05, 0.3, 27))],
					[dumpAge + between(240, 720, 28), peak + ln(between(0.01, 0.06, 29))]
				],
				rugAge: null
			};
		}
		case 'ascend': {
			const peakAge = between(180, 1080, 20);
			const peak = ln(between(22, 160, 21));
			const chop = peakAge + between(240, 900, 22);
			const fadeAge = chop + between(1440, 4320, 23);
			const leg = peak * between(0.45, 0.65, 24);
			return {
				keys: [
					[0, 0],
					[peakAge * 0.3, leg],
					[peakAge * 0.42, leg - between(0.3, 0.8, 25)],
					[peakAge * 0.75, peak - between(0.2, 0.6, 26)],
					[peakAge, peak],
					[chop, peak + ln(between(0.35, 0.8, 27))],
					[fadeAge, peak + ln(between(0.05, 0.25, 28))]
				],
				rugAge: null
			};
		}
		case 'legend': {
			// Stage after stage over a day or three, then a long, slow comedown
			const peakAge = between(1440, 4320, 20);
			const peak = ln(between(500, 15000, 21));
			const keys: [number, number][] = [[0, 0]];
			const stages = 4;
			for (let s = 1; s <= stages; s++) {
				const age = (peakAge * s) / (stages + 1);
				const level = (peak * s) / (stages + 1) + between(-0.4, 0.4, 30 + s);
				keys.push([age, level]);
				keys.push([age + between(40, 180, 40 + s), level - between(0.3, 0.9, 50 + s)]);
			}
			keys.push([peakAge, peak]);
			keys.push([peakAge + between(720, 2880, 22), peak + ln(between(0.25, 0.6, 23))]);
			keys.push([peakAge + between(5760, 10080, 24), peak + ln(between(0.05, 0.2, 25))]);
			keys.sort((a, b) => a[0] - b[0]);
			return { keys, rugAge: null };
		}
	}
}

/** Where the shape is at `age`: straight lines (in log terms) between keypoints. */
function shapeAt(keys: [number, number][], age: number): number {
	if (age <= keys[0][0]) return keys[0][1];
	for (let i = 1; i < keys.length; i++) {
		const [a1, l1] = keys[i];
		if (age <= a1) {
			const [a0, l0] = keys[i - 1];
			return a1 === a0 ? l1 : l0 + ((l1 - l0) * (age - a0)) / (a1 - a0);
		}
	}
	return keys[keys.length - 1][1];
}

/** First age the shape reaches `level`, or null. */
function firstReach(keys: [number, number][], level: number): number | null {
	for (let i = 1; i < keys.length; i++) {
		const [a0, l0] = keys[i - 1];
		const [a1, l1] = keys[i];
		if (l1 >= level && l0 < level) return a0 + ((a1 - a0) * (level - l0)) / (l1 - l0);
	}
	return null;
}

/** The coin launched in slot `id`, or null if nobody launched one then. */
export function coinAt(gameId: number, id: number, cityName = ''): Coin | null {
	if (!Number.isInteger(id) || id < 0) return null;
	const r = (n: number) => seeded(gameId, 'hopium', id, n);
	if (r(0) >= LAUNCH_CHANCE) return null;
	const launch = id * LAUNCH_SLOT_MINUTES + Math.floor(r(1) * LAUNCH_SLOT_MINUTES);
	const fate = fateFor(r(2));
	const startMcap = 3500 + r(3) * 3000;
	const { keys, rugAge } = shapeFor(fate, r);
	const ascend = firstReach(keys, ln(ASCEND_MCAP / startMcap));
	// Rugs keep a big bag; anyone can, now and then
	const devShare = fate === 'rug' ? 0.07 + r(4) * 0.18 : r(5) < 0.25 ? 0.05 + r(4) * 0.1 : r(4) * 0.05;
	return {
		id,
		launch,
		...naming(r, cityName),
		dev: handle(gameId, id, 'dev'),
		devShare,
		fate,
		startMcap,
		keys,
		ascendAge: ascend,
		rugAge,
		endAge: keys[keys.length - 1][0]
	};
}

/** Smooth value noise in [-1, 1] at `t` with features every `period` minutes. */
function valueNoise(key: string, t: number, period: number): number {
	const x = t / period;
	const i = Math.floor(x);
	const f = x - i;
	const a = seeded(key, period, i) * 2 - 1;
	const b = seeded(key, period, i + 1) * 2 - 1;
	const s = f * f * (3 - 2 * f);
	return a + (b - a) * s;
}

const OCTAVES: readonly [number, number][] = [
	[2, 0.035],
	[7, 0.07],
	[23, 0.11],
	[71, 0.14],
	[240, 0.18]
];

/** The coin's market cap at Hopium minute `t`, or null before it launched. */
export function mcapAt(gameId: number, coin: Coin, t: number): number | null {
	const age = t - coin.launch;
	if (age < 0) return null;
	const key = `${gameId}:hopium:${coin.id}`;
	let noise = 0;
	for (const [period, amp] of OCTAVES) noise += amp * valueNoise(key, age, period);
	// Calm at the very start, and quieter once the story's over
	const settle = Math.min(1, age / 12);
	const alive = age > coin.endAge ? Math.max(0.2, 1 - (age - coin.endAge) / 720) : 1;
	return coin.startMcap * Math.exp(shapeAt(coin.keys, age) + noise * settle * alive);
}

/** Price per token from a market cap. */
export function priceOf(mcap: number): number {
	return mcap / TOKEN_SUPPLY;
}

/** Whether the coin has left the bonding curve by `t`. */
export function ascended(coin: Coin, t: number): boolean {
	return coin.ascendAge !== null && t - coin.launch >= coin.ascendAge;
}

/** Whether the dev has dumped on everyone by `t`. */
export function rugged(coin: Coin, t: number): boolean {
	return coin.rugAge !== null && t - coin.launch >= coin.rugAge;
}

/** Bonding curve progress, 0-1 (1 once it's ascended). */
export function curveProgress(coin: Coin, mcap: number, t: number): number {
	if (ascended(coin, t)) return 1;
	return Math.max(0, Math.min(0.99, (mcap - coin.startMcap) / (ASCEND_MCAP - coin.startMcap)));
}

/** Whether it's still on the board at `t`: launched, and its story not long over. */
export function onBoard(coin: Coin, t: number): boolean {
	const age = t - coin.launch;
	return age >= 0 && age <= coin.endAge + AFTERLIFE_HOURS * 60;
}

/** The slot a Hopium minute falls in. */
export function slotOf(t: number): number {
	return Math.floor(t / LAUNCH_SLOT_MINUTES);
}

/** The longest any coin stays on the board, in slots (a legend's comedown). */
const LONGEST_SLOTS = Math.ceil((4320 + 10080 + AFTERLIFE_HOURS * 60) / LAUNCH_SLOT_MINUTES);

/** Every coin on the board at `t`, newest first. */
export function boardCoins(gameId: number, t: number, cityName = ''): Coin[] {
	const out: Coin[] = [];
	const last = slotOf(t);
	for (let id = last; id >= Math.max(0, last - LONGEST_SLOTS); id--) {
		const coin = coinAt(gameId, id, cityName);
		if (coin && onBoard(coin, t)) out.push(coin);
	}
	return out;
}

// --- Trading -----------------------------------------------------------------

/**
 * Buying with `dollars` at market cap `mcap`: the fee comes off first, then
 * the rest goes into the pool (constant product), so the fill gets worse the
 * bigger the buy is next to the pool.
 */
export function buyQuote(mcap: number, dollars: number): { tokens: number; fee: number; avgPrice: number; impact: number } {
	const fee = dollars * HOPIUM_FEE_RATE;
	const spend = dollars - fee;
	const reserve = LIQUIDITY_SHARE * mcap;
	const poolTokens = LIQUIDITY_SHARE * TOKEN_SUPPLY;
	const tokens = (poolTokens * spend) / (reserve + spend);
	const price = priceOf(mcap);
	const avgPrice = tokens > 0 ? spend / tokens : price;
	return { tokens, fee, avgPrice, impact: avgPrice / price - 1 };
}

/** Selling `tokens` at market cap `mcap`: dollars back after the fee. */
export function sellQuote(mcap: number, tokens: number): { dollars: number; fee: number; avgPrice: number; impact: number } {
	const reserve = LIQUIDITY_SHARE * mcap;
	const poolTokens = LIQUIDITY_SHARE * TOKEN_SUPPLY;
	const gross = (reserve * tokens) / (poolTokens + tokens);
	const fee = gross * HOPIUM_FEE_RATE;
	const price = priceOf(mcap);
	const avgPrice = tokens > 0 ? gross / tokens : price;
	return { dollars: gross - fee, fee, avgPrice, impact: avgPrice / price - 1 };
}

// --- The chatter: trades and replies that aren't yours ---------------------------

export interface FakeTrade {
	t: number;
	who: string;
	side: 'buy' | 'sell';
	dollars: number;
	/** The dev dumping their bag. */
	dev: boolean;
}

/** Whether the chart was going up into minute `t` (the last few minutes). */
function rising(gameId: number, coin: Coin, t: number): boolean {
	const now = mcapAt(gameId, coin, t) ?? 0;
	const before = mcapAt(gameId, coin, Math.max(coin.launch, t - 4)) ?? now;
	return now >= before;
}

/** How busy a coin is at an age, 0-1: wild young, sleepy once it's done. */
function busyness(coin: Coin, age: number): number {
	if (age > coin.endAge) return 0.08;
	return age < 120 ? 0.9 : coin.fate === 'ascend' || coin.fate === 'legend' ? 0.8 : 0.45;
}

/** The latest trades by other people up to `t`, newest first. */
export function recentTrades(gameId: number, coin: Coin, t: number, count = 12): FakeTrade[] {
	const out: FakeTrade[] = [];
	for (let m = t; m >= coin.launch && out.length < count && t - m < 600; m--) {
		const age = m - coin.launch;
		if (coin.rugAge !== null && Math.floor(coin.rugAge) === age) {
			const mcap = mcapAt(gameId, coin, m - 1) ?? coin.startMcap;
			out.push({ t: m, who: coin.dev, side: 'sell', dollars: mcap * coin.devShare * 0.8, dev: true });
			continue;
		}
		const r = (n: number) => seeded(gameId, 'hopium-trade', coin.id, m, n);
		if (r(0) > busyness(coin, age)) continue;
		const mcap = mcapAt(gameId, coin, m) ?? coin.startMcap;
		const up = rising(gameId, coin, m);
		const side = r(1) < (up ? 0.68 : 0.32) ? 'buy' : 'sell';
		const dollars = mcap * 0.0015 * Math.exp((r(2) - 0.3) * 3.2);
		out.push({ t: m, who: handle(gameId, coin.id, m, 'trade'), side, dollars, dev: false });
	}
	return out;
}

const REPLIES: Record<'early' | 'up' | 'down' | 'rugged' | 'ascended' | 'dead', string[]> = {
	early: [
		'first', 'dev based?', 'aping in', 'chart looks clean', 'name is so dumb I have to buy', 'we are so early',
		'is this the one', 'ok I bought some, don\'t let me down', 'gm {ticker} fam'
	],
	up: [
		'LFG 🚀', 'just put my rent in', 'sending it', 'chart looks like a ski jump', '100x easy', 'told my wife it\'s a savings account',
		'who\'s selling?? stop selling', 'still early', 'I\'m never working again', '{ticker} to $10M', 'quitting my job tomorrow',
		'my landlord is going to be so confused', 'buy the {noun} or stay poor', 'not selling a single token', 'up only 📈'
	],
	down: [
		'dev??', 'just a dip, hold', 'who sold', 'bagholders unite', 'pain', 'buying the dip (again)', 'is it over',
		'paper hands everywhere', 'shake out the weak ones', 'I\'ll be at work on Monday I guess', 'zoom out', 'healthy pullback (please)'
	],
	rugged: [
		'RUGGED', 'dev is a crook', 'I can\'t tell my wife', 'classic', 'of course', 'dev bought a jet ski with my money',
		'I\'m going to find this dev', 'lesson learned (I will do it again)', 'reporting this to the police (they will laugh)', 'my rent 😭'
	],
	ascended: [
		'WE ASCENDED 🎓', 'off the curve', 'told you', 'next stop $10M', 'dev is a legend', 'I was here at $5k',
		'my grandkids will hear about {ticker}', 'buy the dip or regret it forever', 'this is the {noun} cycle'
	],
	dead: ['anyone still here?', 'gm', 'dead coin', 'community takeover?', '🪦', 'f', 'I\'m still holding. idk why', 'it\'ll come back']
};

export interface Reply {
	t: number;
	who: string;
	text: string;
}

/** The comment thread under a coin, newest first. */
export function recentReplies(gameId: number, coin: Coin, t: number, count = 10): Reply[] {
	const out: Reply[] = [];
	const noun = coin.name.split(' ').pop()?.toLowerCase() ?? 'coin';
	for (let m = t; m >= coin.launch && out.length < count && t - m < 2880; m--) {
		const age = m - coin.launch;
		const r = (n: number) => seeded(gameId, 'hopium-reply', coin.id, m, n);
		if (r(0) > busyness(coin, age) * 0.22) continue;
		const mood =
			age > coin.endAge
				? 'dead'
				: rugged(coin, m)
					? 'rugged'
					: age < 10
						? 'early'
						: ascended(coin, m) && r(3) < 0.35
							? 'ascended'
							: rising(gameId, coin, m)
								? 'up'
								: 'down';
		const text = pick(REPLIES[mood], r(1)).replaceAll('{ticker}', `$${coin.ticker}`).replaceAll('{noun}', noun);
		out.push({ t: m, who: handle(gameId, coin.id, m, 'reply'), text });
	}
	return out;
}

// --- Labels --------------------------------------------------------------------

/** "$4.8K", "$12.3M", "$1.20B". */
export function compactMoney(n: number): string {
	const abs = Math.abs(n);
	const sign = n < 0 ? '−' : '';
	// "$1K", not "$1.0K"
	const short = (n: number, digits: number) => n.toFixed(digits).replace(/\.0+$/, '');
	if (abs >= 1e9) return `${sign}$${short(abs / 1e9, 2)}B`;
	if (abs >= 1e6) return `${sign}$${short(abs / 1e6, abs >= 1e8 ? 0 : 1)}M`;
	if (abs >= 1e3) return `${sign}$${short(abs / 1e3, abs >= 1e5 ? 0 : 1)}K`;
	if (abs >= 1) return `${sign}$${abs.toFixed(0)}`;
	return `${sign}$${abs.toFixed(2)}`;
}

/** "12.3M", "840K" tokens. */
export function compactTokens(n: number): string {
	if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
	if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
	if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
	return n.toFixed(0);
}

/** "$0.0000048" style: enough digits to see something move. */
export function tokenPriceLabel(price: number): string {
	if (price <= 0) return '$0';
	const digits = Math.max(2, Math.min(12, 3 - Math.floor(Math.log10(price))));
	return `$${price.toFixed(digits)}`;
}

/** "4m", "3h", "2d" since a Hopium minute. */
export function ageLabel(minutes: number): string {
	if (minutes < 60) return `${Math.max(0, Math.floor(minutes))}m`;
	if (minutes < MINUTES_PER_DAY) return `${Math.floor(minutes / 60)}h`;
	return `${Math.floor(minutes / MINUTES_PER_DAY)}d`;
}
