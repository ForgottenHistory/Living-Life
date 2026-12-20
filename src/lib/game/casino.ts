/**
 * The casino's games: slots, roulette, blackjack, mines and the rocket
 * (a crash game), and the VIP levels. Rules, paytables and
 * scoring, shared by client and server; pure. The dice are thrown on the
 * server only (`casinoService`), with `crypto.randomInt`.
 */

export const CASINO_LOCATION_ID = 'casino';

/**
 * The Gilded Ace's phone app: the same games from anywhere, at any hour.
 * At the casino while it's open you're at the tables; anywhere else (or
 * there after closing) you're playing online. Rounds take the same time.
 */
export const ONLINE_CASINO_NAME = 'Gilded Ace Online';

/** Rounds of history the app shows at a time (more load on request). */
export const HISTORY_PAGE = 30;

/** Minutes of clock each round takes (a long night at the tables burns time and fatigue). */
export const SLOT_SPIN_MINUTES = 1;
export const ROULETTE_SPIN_MINUTES = 2;
export const BLACKJACK_HAND_MINUTES = 3;
/** Mines and the rocket: charged when the round starts, like a blackjack deal. */
export const MINES_ROUND_MINUTES = 2;
export const CRASH_ROUND_MINUTES = 1;

/** Table limits. */
export const SLOTS_MIN_BET = 1;
export const SLOTS_MAX_BET = 100;
export const ROULETTE_MIN_BET = 5;
export const ROULETTE_MAX_BET = 500;
export const BLACKJACK_MIN_BET = 10;
export const BLACKJACK_MAX_BET = 500;
export const MINES_MIN_BET = 1;
export const MINES_MAX_BET = 500;
export const CRASH_MIN_BET = 1;
export const CRASH_MAX_BET = 500;

/** A round that wins or loses at least this much goes into the feed. */
export const CASINO_FEED_THRESHOLD = 1000;

export type CasinoGame = 'slots' | 'roulette' | 'blackjack' | 'mines' | 'crash';

export const CASINO_GAMES: CasinoGame[] = ['slots', 'roulette', 'blackjack', 'mines', 'crash'];

export const GAME_LABEL: Record<CasinoGame, string> = {
	slots: 'Slots',
	roulette: 'Roulette',
	blackjack: 'Blackjack',
	mines: 'Mines',
	crash: 'Rocket'
};

export const BET_LIMITS: Record<CasinoGame, { min: number; max: number }> = {
	slots: { min: SLOTS_MIN_BET, max: SLOTS_MAX_BET },
	roulette: { min: ROULETTE_MIN_BET, max: ROULETTE_MAX_BET },
	blackjack: { min: BLACKJACK_MIN_BET, max: BLACKJACK_MAX_BET },
	mines: { min: MINES_MIN_BET, max: MINES_MAX_BET },
	crash: { min: CRASH_MIN_BET, max: CRASH_MAX_BET }
};

/** Why a bet can't be placed, or null. Whole dollars, within limits, affordable. */
export function betProblem(game: CasinoGame, bet: unknown, money: number): string | null {
	const { min, max } = BET_LIMITS[game];
	if (typeof bet !== 'number' || !Number.isInteger(bet) || bet <= 0) return 'Bets are in whole dollars';
	if (bet < min) return `The minimum bet is $${min}`;
	if (bet > max) return `The maximum bet is $${max}`;
	if (bet > money) return "You don't have that much";
	return null;
}

// ── Slots ──

export type SlotSymbol = 'club' | 'diamond' | 'heart' | 'spade' | 'star' | 'seven';

/** Each reel's symbols and how many stops each has (every reel the same). */
export const REEL: { symbol: SlotSymbol; glyph: string; weight: number }[] = [
	{ symbol: 'club', glyph: '♣', weight: 9 },
	{ symbol: 'diamond', glyph: '♦', weight: 8 },
	{ symbol: 'heart', glyph: '♥', weight: 6 },
	{ symbol: 'spade', glyph: '♠', weight: 5 },
	{ symbol: 'star', glyph: '★', weight: 3 },
	{ symbol: 'seven', glyph: '7', weight: 1 }
];

export const REEL_STOPS = REEL.reduce((sum, r) => sum + r.weight, 0);

/** Three of a kind pays this many times the bet (the bet included). */
export const SLOT_TRIPLES: Record<SlotSymbol, number> = {
	club: 5,
	diamond: 8,
	heart: 16,
	spade: 40,
	star: 100,
	seven: 500
};
/** Any two stars, and any one star (your bet back). */
export const SLOT_TWO_STARS = 5;
export const SLOT_ONE_STAR = 1;

export function glyphOf(symbol: SlotSymbol): string {
	return REEL.find((r) => r.symbol === symbol)?.glyph ?? '?';
}

/** The symbol at stop `n` (0 ≤ n < REEL_STOPS). */
export function symbolAtStop(n: number): SlotSymbol {
	let left = n;
	for (const r of REEL) {
		if (left < r.weight) return r.symbol;
		left -= r.weight;
	}
	return REEL[REEL.length - 1].symbol;
}

/** What a line pays, as a multiple of the bet (0 for nothing). */
export function slotMultiplier(line: SlotSymbol[]): number {
	const [a, b, c] = line;
	if (a === b && b === c) return SLOT_TRIPLES[a];
	const stars = line.filter((s) => s === 'star').length;
	if (stars === 2) return SLOT_TWO_STARS;
	if (stars === 1) return SLOT_ONE_STAR;
	return 0;
}

// ── Roulette (European: one zero) ──

export const ROULETTE_NUMBERS = 37;
/** The pockets round a European wheel, clockwise from the zero. */
export const WHEEL_ORDER = [
	0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
];
export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type RouletteBet =
	| { kind: 'red' }
	| { kind: 'black' }
	| { kind: 'odd' }
	| { kind: 'even' }
	| { kind: 'dozen'; dozen: 1 | 2 | 3 }
	| { kind: 'number'; number: number };

export function rouletteColour(n: number): 'red' | 'black' | 'green' {
	if (n === 0) return 'green';
	return RED_NUMBERS.has(n) ? 'red' : 'black';
}

/** A bet from the client, checked, or null if it isn't one. */
export function parseRouletteBet(raw: unknown): RouletteBet | null {
	if (!raw || typeof raw !== 'object') return null;
	const bet = raw as Record<string, unknown>;
	switch (bet.kind) {
		case 'red':
		case 'black':
		case 'odd':
		case 'even':
			return { kind: bet.kind };
		case 'dozen':
			return bet.dozen === 1 || bet.dozen === 2 || bet.dozen === 3 ? { kind: 'dozen', dozen: bet.dozen } : null;
		case 'number':
			return typeof bet.number === 'number' && Number.isInteger(bet.number) && bet.number >= 0 && bet.number < ROULETTE_NUMBERS
				? { kind: 'number', number: bet.number }
				: null;
		default:
			return null;
	}
}

/** Paid to one: even chances 1, dozens 2, a single number 35. */
export function roulettePayout(bet: RouletteBet): number {
	switch (bet.kind) {
		case 'dozen':
			return 2;
		case 'number':
			return 35;
		default:
			return 1;
	}
}

export function rouletteWins(bet: RouletteBet, n: number): boolean {
	switch (bet.kind) {
		case 'red':
			return rouletteColour(n) === 'red';
		case 'black':
			return rouletteColour(n) === 'black';
		case 'odd':
			return n !== 0 && n % 2 === 1;
		case 'even':
			return n !== 0 && n % 2 === 0;
		case 'dozen':
			return n !== 0 && Math.ceil(n / 12) === bet.dozen;
		case 'number':
			return n === bet.number;
	}
}

export function rouletteBetLabel(bet: RouletteBet): string {
	switch (bet.kind) {
		case 'dozen':
			return ['1st', '2nd', '3rd'][bet.dozen - 1] + ' dozen';
		case 'number':
			return `number ${bet.number}`;
		default:
			return bet.kind;
	}
}

// ── Blackjack ──

/** Decks in the shoe, shuffled fresh for every hand. */
export const BLACKJACK_DECKS = 6;
/** The dealer stands on this or more (soft totals included). */
export const DEALER_STANDS_ON = 17;
/** A natural pays 3:2. */
export const BLACKJACK_PAYS = 1.5;

/** A card as "<rank><suit>", e.g. "10♠", "A♥". */
export type Card = string;

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export const SUITS = ['♠', '♥', '♦', '♣'] as const;

export function cardRank(card: Card): string {
	return card.slice(0, -1);
}

export function cardSuit(card: Card): string {
	return card.slice(-1);
}

export function isRedSuit(card: Card): boolean {
	const s = cardSuit(card);
	return s === '♥' || s === '♦';
}

/** Best total of a hand, and whether an ace is still counting as 11. */
export function handValue(cards: Card[]): { total: number; soft: boolean } {
	let total = 0;
	let aces = 0;
	for (const card of cards) {
		const rank = cardRank(card);
		if (rank === 'A') {
			aces++;
			total += 11;
		} else if (rank === 'J' || rank === 'Q' || rank === 'K') total += 10;
		else total += parseInt(rank);
	}
	while (total > 21 && aces > 0) {
		total -= 10;
		aces--;
	}
	return { total, soft: aces > 0 };
}

export function isBlackjack(cards: Card[]): boolean {
	return cards.length === 2 && handValue(cards).total === 21;
}

export type BlackjackOutcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust' | 'dealer_blackjack';

/** What a finished hand returns to you, the stake included (0 for a loss). */
export function blackjackReturn(outcome: BlackjackOutcome, stake: number): number {
	switch (outcome) {
		case 'blackjack':
			return stake * (1 + BLACKJACK_PAYS);
		case 'win':
			return stake * 2;
		case 'push':
			return stake;
		default:
			return 0;
	}
}

export const OUTCOME_LABEL: Record<BlackjackOutcome, string> = {
	blackjack: 'Blackjack!',
	win: 'You win',
	push: 'Push',
	lose: 'Dealer wins',
	bust: 'Bust',
	dealer_blackjack: 'Dealer has blackjack'
};

// ── Mines ──

/** A 5×5 board; pick how many mines hide in it. */
export const MINES_TILES = 25;
export const MINES_MIN = 1;
export const MINES_MAX = MINES_TILES - 1;
/** What a fair game would pay is scaled by this (97% returned). */
export const MINES_RTP = 0.97;

/**
 * What cashing out pays after `revealed` safe tiles with `mines` on the board,
 * as a multiple of the stake: the fair odds of getting that far, times
 * MINES_RTP. 1 before any tile (cashing out then just hands the stake back).
 */
export function minesMultiplier(mines: number, revealed: number): number {
	if (revealed <= 0) return 1;
	let fair = 1;
	for (let i = 0; i < revealed; i++) fair *= (MINES_TILES - i) / (MINES_TILES - mines - i);
	return Math.floor(fair * MINES_RTP * 100) / 100;
}

/** Why a mine count can't be played, or null. */
export function minesProblem(mines: unknown): string | null {
	if (typeof mines !== 'number' || !Number.isInteger(mines) || mines < MINES_MIN || mines > MINES_MAX) {
		return `Pick ${MINES_MIN} to ${MINES_MAX} mines`;
	}
	return null;
}

// ── The rocket (a crash game) ──

/** The share returned on average, wherever you cash out. */
export const CRASH_RTP = 0.97;
/** How fast the multiplier climbs: it doubles every this many milliseconds (real time). */
export const CRASH_DOUBLE_MS = 6000;
const CRASH_GROWTH = Math.LN2 / CRASH_DOUBLE_MS;

/**
 * Where a rocket blows up, from a uniform draw `u` in [0, 1): the chance it
 * gets past x is CRASH_RTP / x, so a few go off at 1.00× on the pad.
 */
export function crashPointFor(u: number): number {
	return Math.max(1, Math.floor((CRASH_RTP / (1 - u)) * 100) / 100);
}

/** The multiplier `ms` after lift-off, to the cent. */
export function crashMultiplierAt(ms: number): number {
	return Math.floor(Math.exp(CRASH_GROWTH * Math.max(0, ms)) * 100) / 100;
}

/** Milliseconds after lift-off when the multiplier reaches `multiplier`. */
export function crashMsFor(multiplier: number): number {
	return Math.ceil(Math.log(Math.max(1, multiplier)) / CRASH_GROWTH);
}

/** Why an auto cash-out target won't do, or null (none is fine). */
export function autoCashoutProblem(target: unknown): string | null {
	if (target === null || target === undefined) return null;
	if (typeof target !== 'number' || !Number.isFinite(target) || target < 1.01) return 'Auto cash-out starts at 1.01×';
	return null;
}

// ── VIP ──

/**
 * VIP levels, earned by the money you've staked at the Gilded Ace (every
 * game, at the tables or online; wins and losses alike). `tier` names the
 * colour each level wears (`--casino-vip-<tier>`).
 */
export const VIP_LEVELS: { level: number; name: string; tier: string; wagered: number }[] = [
	{ level: 0, name: 'Guest', tier: 'guest', wagered: 0 },
	{ level: 1, name: 'Bronze', tier: 'bronze', wagered: 1_000 },
	{ level: 2, name: 'Silver', tier: 'silver', wagered: 5_000 },
	{ level: 3, name: 'Gold', tier: 'gold', wagered: 20_000 },
	{ level: 4, name: 'Platinum', tier: 'platinum', wagered: 75_000 },
	{ level: 5, name: 'Diamond', tier: 'diamond', wagered: 250_000 },
	{ level: 6, name: 'Diamond Platinum', tier: 'diamond-platinum', wagered: 1_000_000 }
];

export type VipLevel = (typeof VIP_LEVELS)[number];

/** "VIP 3 · Gold", or "Guest" before the first level. */
export function vipTitle(v: VipLevel): string {
	return v.level === 0 ? v.name : `VIP ${v.level} · ${v.name}`;
}

/** Your level for what you've staked, the next one, and how far along to it (0-1; 1 at the top). */
export function vipStatus(wagered: number): { current: VipLevel; next: VipLevel | null; progress: number } {
	let i = 0;
	while (i + 1 < VIP_LEVELS.length && wagered >= VIP_LEVELS[i + 1].wagered) i++;
	const current = VIP_LEVELS[i];
	const next = VIP_LEVELS[i + 1] ?? null;
	const progress = next ? (wagered - current.wagered) / (next.wagered - current.wagered) : 1;
	return { current, next, progress: Math.min(1, Math.max(0, progress)) };
}
