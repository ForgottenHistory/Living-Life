/**
 * The stock market: a handful of authored, fictional companies whose prices
 * move every in-game hour. Shared by client and server; pure.
 *
 * **Prices are computed, never stored.** Each life's market is a seeded random
 * walk: the move in hour `i` comes from a hash of (game id, ticker, i), so the
 * price at any game time can be worked out again and reloading never rewrites
 * history. Two lives get two different markets.
 *
 * Hours are counted from MARKET_HISTORY_DAYS before day 1 (`hourIndex`). Ordinary stocks only move
 * while the market is open (weekdays MARKET_OPEN–MARKET_CLOSE); crypto moves
 * every hour of every day.
 */
import { DAYS_PER_WEEK, HOURS_PER_DAY } from './clock';
import { SEASON_DAYS } from './seasons';

export interface Stock {
	ticker: string;
	name: string;
	sector: string;
	/** One line on what it is. */
	blurb: string;
	/** Price where the market's history begins (MARKET_HISTORY_DAYS before day 1). */
	startPrice: number;
	/** Expected log-return per moving hour (before volatility). */
	drift: number;
	/** Standard deviation of the log-return per moving hour. */
	volatility: number;
	/** Chance per moving hour of a news jump. */
	jumpChance: number;
	/** Size of a jump as a log-return: between `jumpSize` and twice it. */
	jumpSize: number;
	/** Chance a jump is good news. */
	jumpUpChance: number;
	/** Trades and moves around the clock. */
	allHours: boolean;
	/**
	 * Yearly dividend as a share of the price, paid out weekly to holders
	 * (`weeklyDividend`); 0 for none. A game year is four seasons.
	 */
	dividendYield: number;
	/** What the papers say when it jumps. */
	headlines: { up: string[]; down: string[] };
}

/** The market opens and closes on the hour, weekdays only. */
export const MARKET_OPEN = 9;
export const MARKET_CLOSE = 17;

/** A flat fee per trade, plus a share of its value. */
export const TRADE_FEE = 2;
export const TRADE_FEE_RATE = 0.001;

/** Prices never go below this (a penny stock is still a stock). */
export const MIN_PRICE = 0.01;

/** How many moving hours the sparkline shows. */
export const SPARK_POINTS = 40;

/** A sale whose profit or loss is at least this goes into the feed. */
export const TRADE_FEED_THRESHOLD = 250;

export const STOCKS: readonly Stock[] = [
	{
		ticker: 'BEAN',
		name: 'Daily Grind Coffee Co.',
		sector: 'Food & drink',
		blurb: 'The café chain behind the Corner Café and a hundred like it. Dull, steady, everywhere.',
		startPrice: 42,
		drift: 0.0003,
		volatility: 0.004,
		jumpChance: 0.004,
		jumpSize: 0.05,
		jumpUpChance: 0.55,
		allHours: false,
		dividendYield: 0.03,
		headlines: {
			up: [
				'Daily Grind posts record quarter as the city drinks more coffee than ever',
				'Daily Grind announces a new seasonal latte; the queues are already round the block',
				'Daily Grind to open fifty new cafés next year'
			],
			down: [
				'Bean prices spike after a bad harvest; Daily Grind warns on margins',
				'Health inspectors close three Daily Grind branches',
				'Daily Grind baristas walk out over pay'
			]
		}
	},
	{
		ticker: 'SPIR',
		name: 'Spire Systems',
		sector: 'Tech',
		blurb: 'The software firm that fills the top half of the office tower. Big promises, bigger swings.',
		startPrice: 118,
		drift: 0.0006,
		volatility: 0.011,
		jumpChance: 0.006,
		jumpSize: 0.09,
		jumpUpChance: 0.55,
		allHours: false,
		dividendYield: 0,
		headlines: {
			up: [
				'Spire Systems unveils an AI assistant that actually works; analysts scramble',
				'Spire Systems wins a huge government contract',
				'Spire Systems beats earnings by a mile'
			],
			down: [
				'Spire Systems hit by a data breach; millions of passwords leaked',
				'Spire Systems CEO resigns suddenly; "personal reasons"',
				'Spire Systems delays its flagship product again'
			]
		}
	},
	{
		ticker: 'NOOD',
		name: 'Lantern Noodle Group',
		sector: 'Food & drink',
		blurb: 'Owns the Noodle Lantern and a string of ramen bars across the region.',
		startPrice: 19,
		drift: 0.0004,
		volatility: 0.007,
		jumpChance: 0.005,
		jumpSize: 0.07,
		jumpUpChance: 0.5,
		allHours: false,
		dividendYield: 0.02,
		headlines: {
			up: [
				'Lantern Noodle\'s instant ramen line sells out nationwide',
				'Food critic calls the Noodle Lantern "the best bowl in the country"',
				'Lantern Noodle agrees a buyout at a fat premium; shares leap'
			],
			down: [
				'Lantern Noodle recalls a batch of broth',
				'Lantern Noodle\'s expansion stalls; two new branches close',
				'Rice and flour costs squeeze Lantern Noodle'
			]
		}
	},
	{
		ticker: 'KEYS',
		name: 'Keystone Realty Group',
		sector: 'Property',
		blurb: 'The estate agents on the high street, and the landlords behind half the city\'s flats.',
		startPrice: 64,
		drift: 0.0004,
		volatility: 0.005,
		jumpChance: 0.004,
		jumpSize: 0.06,
		jumpUpChance: 0.55,
		allHours: false,
		dividendYield: 0.045,
		headlines: {
			up: [
				'City rents hit a new high; Keystone Realty cashes in',
				'Keystone Realty buys up the old riverside warehouses',
				'Interest rates cut; property stocks rally'
			],
			down: [
				'City council caps rent rises; Keystone Realty slumps',
				'Keystone Realty sued by tenants over mould',
				'Interest rates up again; buyers vanish'
			]
		}
	},
	{
		ticker: 'ACE',
		name: 'Gilded Ace Resorts',
		sector: 'Leisure',
		blurb: 'Runs the Gilded Ace casino downtown. The house always wins; the shareholders usually do.',
		startPrice: 37,
		drift: 0.0005,
		volatility: 0.008,
		jumpChance: 0.005,
		jumpSize: 0.08,
		jumpUpChance: 0.5,
		allHours: false,
		dividendYield: 0.025,
		headlines: {
			up: [
				'Gilded Ace reports its best month ever at the tables',
				'Gilded Ace wins a licence for a second casino',
				'High roller loses a fortune at the Gilded Ace; quarterly profits soar'
			],
			down: [
				'Gilded Ace fined for lax checks at the door',
				'Card counters take the Gilded Ace for millions',
				'City votes on a gambling tax; Gilded Ace tumbles'
			]
		}
	},
	{
		ticker: 'MRCL',
		name: 'Miracle Labs',
		sector: 'Health',
		blurb: 'A biotech start-up with one drug in trials and a lot of hope. Lottery ticket or rocket ship.',
		startPrice: 8.5,
		drift: -0.0004,
		volatility: 0.02,
		jumpChance: 0.008,
		jumpSize: 0.25,
		jumpUpChance: 0.45,
		allHours: false,
		dividendYield: 0,
		headlines: {
			up: [
				'Miracle Labs\' trial results stun researchers',
				'Miracle Labs fast-tracked by regulators',
				'Big pharma circles Miracle Labs'
			],
			down: [
				'Miracle Labs\' trial halted after side effects',
				'Miracle Labs needs more cash; shareholders diluted',
				'Short seller calls Miracle Labs "a science fair project"'
			]
		}
	},
	{
		ticker: 'CITY',
		name: 'City 500 Index Fund',
		sector: 'Fund',
		blurb: 'A slice of every big company in the region in one share. Boring on purpose; the slow way to get rich.',
		startPrice: 250,
		drift: 0.00035,
		volatility: 0.0025,
		jumpChance: 0.002,
		jumpSize: 0.025,
		jumpUpChance: 0.55,
		allHours: false,
		dividendYield: 0.018,
		headlines: {
			up: [
				'Strong jobs numbers lift the whole market',
				'Central bank holds rates; stocks rally across the board',
				'Consumer spending surges; the City 500 hits a record'
			],
			down: [
				'Recession fears drag the market lower',
				'Inflation comes in hot; the City 500 slides',
				'A bad day everywhere: every sector ends in the red'
			]
		}
	},
	{
		ticker: 'BOND',
		name: 'Harbour Treasury Bond Fund',
		sector: 'Bonds',
		blurb: 'Government bonds: barely moves, pays a steady income. Where money goes to sleep.',
		startPrice: 100,
		drift: 0.00005,
		volatility: 0.0007,
		jumpChance: 0.001,
		jumpSize: 0.01,
		jumpUpChance: 0.5,
		allHours: false,
		dividendYield: 0.05,
		headlines: {
			up: ['Rates cut unexpectedly; bond prices rise', 'Investors flee stocks for the safety of bonds'],
			down: ['Rates up again; bond prices dip', 'The city sells a pile of new bonds; prices soften']
		}
	},
	{
		ticker: 'HYPE',
		name: 'HypeCoin',
		sector: 'Crypto',
		blurb: 'A cryptocurrency with a dog on the logo and no discernible purpose. Trades around the clock.',
		startPrice: 0.42,
		drift: 0.0002,
		volatility: 0.03,
		jumpChance: 0.01,
		jumpSize: 0.25,
		jumpUpChance: 0.5,
		allHours: true,
		dividendYield: 0,
		headlines: {
			up: [
				'A billionaire posts a dog emoji; HypeCoin to the moon',
				'HypeCoin listed on a major exchange',
				'HypeCoin "whales" buy the dip; price explodes'
			],
			down: [
				'HypeCoin exchange goes dark; withdrawals frozen',
				'Regulators call HypeCoin "a meme with a wallet"',
				'HypeCoin founder\'s wallet empties overnight; rug pull feared'
			]
		}
	}
];

/** Weeks in a game year: four seasons of SEASON_DAYS. */
export const WEEKS_PER_YEAR = (SEASON_DAYS * 4) / DAYS_PER_WEEK;

/** One week's dividend per share at `price`. */
export function weeklyDividend(stock: Stock, price: number): number {
	return (price * stock.dividendYield) / WEEKS_PER_YEAR;
}

/** How wild a stock is, from its hourly volatility and news jumps. */
export function riskLabel(stock: Stock): 'Very low' | 'Low' | 'Medium' | 'High' | 'Extreme' {
	const v = stock.volatility + stock.jumpChance * stock.jumpSize;
	if (v < 0.002) return 'Very low';
	if (v < 0.005) return 'Low';
	if (v < 0.01) return 'Medium';
	if (v < 0.025) return 'High';
	return 'Extreme';
}

export function getStock(ticker: string): Stock | null {
	return STOCKS.find((s) => s.ticker === ticker) ?? null;
}

/**
 * The market was trading before your life began: the walk starts this many
 * days before day 1, so a new life already has price history (and its
 * prices on day 1 differ from STOCKS' starting prices, life to life).
 */
export const MARKET_HISTORY_DAYS = 14;

/** Hours since the market's history began (MARKET_HISTORY_DAYS before day 1, 00:00). */
export function hourIndex(day: number, hour: number): number {
	return (day - 1 + MARKET_HISTORY_DAYS) * HOURS_PER_DAY + hour;
}

/** Day and hour of an hour index (days before day 1 are 0 and below). */
export function fromHourIndex(i: number): { day: number; hour: number } {
	return { day: Math.floor(i / HOURS_PER_DAY) + 1 - MARKET_HISTORY_DAYS, hour: i % HOURS_PER_DAY };
}

/** Saturday or Sunday, for any day number (day 1 is a Monday; 0 and below are the days before). */
function weekendDay(day: number): boolean {
	return (((day - 1) % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK >= 5;
}

/** Whether `stock` can be traded (and moves) at this hour. */
export function marketOpen(stock: Stock, day: number, hour: number): boolean {
	if (stock.allHours) return true;
	return !weekendDay(day) && hour >= MARKET_OPEN && hour < MARKET_CLOSE;
}

/** The fee on a trade of `value`. */
export function tradeFee(value: number): number {
	return Math.round((TRADE_FEE + value * TRADE_FEE_RATE) * 100) / 100;
}

/** cyrb53: a fast 53-bit string hash. Uniform in [0, 1) after scaling. */
function hash(text: string): number {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)) / 9007199254740992;
}

/** A seeded uniform in [0, 1) for (seed, key…). */
export function seeded(...key: (string | number)[]): number {
	return hash(key.join(':'));
}

/** A big move in one hour, and the story behind it. */
export interface MarketJump {
	/** The hour it happened in (the price changed by the start of the next). */
	hour: number;
	up: boolean;
	/** Fractional change over that hour, e.g. 0.23 for +23%. */
	change: number;
	headline: string;
}

/**
 * Prices at the start of every hour from 0 to `upTo` (inclusive), and the
 * jumps on the way. Deterministic for (gameId, stock).
 */
export function priceHistory(gameId: number, stock: Stock, upTo: number): { prices: number[]; jumps: MarketJump[] } {
	const prices: number[] = [stock.startPrice];
	const jumps: MarketJump[] = [];
	let price = stock.startPrice;
	for (let i = 0; i < upTo; i++) {
		const { day, hour } = fromHourIndex(i);
		if (marketOpen(stock, day, hour)) {
			const before = price;
			// Box-Muller from two seeded uniforms: a normal shock
			const u1 = Math.max(seeded(gameId, stock.ticker, i, 'a'), 1e-12);
			const u2 = seeded(gameId, stock.ticker, i, 'b');
			const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
			let move = stock.drift - (stock.volatility * stock.volatility) / 2 + stock.volatility * z;
			let jump: { up: boolean } | null = null;
			if (seeded(gameId, stock.ticker, i, 'jump') < stock.jumpChance) {
				const up = seeded(gameId, stock.ticker, i, 'dir') < stock.jumpUpChance;
				const size = stock.jumpSize * (1 + seeded(gameId, stock.ticker, i, 'size'));
				move += up ? size : -size;
				jump = { up };
			}
			price = Math.max(MIN_PRICE, price * Math.exp(move));
			if (jump) {
				const list = jump.up ? stock.headlines.up : stock.headlines.down;
				const pick = Math.floor(seeded(gameId, stock.ticker, i, 'story') * list.length);
				jumps.push({ hour: i, up: jump.up, change: price / before - 1, headline: list[pick] });
			}
		}
		prices.push(price);
	}
	return { prices, jumps };
}

/** Rounded for showing and trading: cents, or a tenth of a cent under a dollar. */
export function roundPrice(price: number): number {
	const scale = price < 1 ? 10000 : 100;
	return Math.round(price * scale) / scale;
}

/** "$0.4213" under a dollar, "$118.20" otherwise. */
export function priceLabel(price: number): string {
	const digits = price < 1 ? 4 : 2;
	return `$${price.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** "+2.31%" / "−0.40%". */
export function percentLabel(change: number): string {
	const pct = (change * 100).toFixed(2);
	return change >= 0 ? `+${pct}%` : `−${pct.replace('-', '')}%`;
}

export interface Quote {
	ticker: string;
	price: number;
	/** Price at the start of today (yesterday's close for stocks). */
	open: number;
	/** Whether it trades right now. */
	isOpen: boolean;
	/** The last SPARK_POINTS moving hours, oldest first, ending with now. */
	spark: number[];
}

/** Where each stock stands at (day, hour) in this life. */
export function quotes(gameId: number, day: number, hour: number): Quote[] {
	const now = hourIndex(day, hour);
	const dayStart = hourIndex(day, 0);
	return STOCKS.map((stock) => {
		const { prices } = priceHistory(gameId, stock, now);
		const spark: number[] = [prices[now]];
		for (let i = now - 1; i >= 0 && spark.length < SPARK_POINTS; i--) {
			const t = fromHourIndex(i);
			if (marketOpen(stock, t.day, t.hour)) spark.unshift(prices[i]);
		}
		return {
			ticker: stock.ticker,
			price: roundPrice(prices[now]),
			open: roundPrice(prices[dayStart]),
			isOpen: marketOpen(stock, day, hour),
			spark: spark.map(roundPrice)
		};
	});
}

/** When the market next opens from (day, hour), for "Opens Monday 09:00". */
export function nextOpen(stock: Stock, day: number, hour: number): { day: number; hour: number } {
	let i = hourIndex(day, hour);
	for (let n = 0; n < HOURS_PER_DAY * 8; n++, i++) {
		const t = fromHourIndex(i);
		if (marketOpen(stock, t.day, t.hour)) return t;
	}
	return { day, hour };
}
