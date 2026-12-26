/**
 * The in-tray at the office: expense claims to approve or refuse against the
 * day's rules. Shared by client and server, pure. A tray is dealt on the
 * server; `isFaulty` judges a claim on both sides, so the page can stamp it at
 * once and the server can mark the pile (`markTray`).
 *
 * A new item or rule is only data. Rules are worked out from the life and day
 * (`rulesFor`), never stored.
 */
import { WEEKDAYS } from './clock';
import { formatMoney } from './money';
import { seeded } from './news';

export type PaperKind = 'meal' | 'taxi' | 'hotel' | 'supplies' | 'gift';

export interface Paper {
	id: number;
	name: string;
	dept: string;
	kind: PaperKind;
	what: string;
	note: string;
	amount: number;
	/** The total on the receipt; null with no receipt attached. */
	receipt: number | null;
	/** How many ate (meals). */
	heads: number;
	/** Index into WEEKDAYS. */
	weekday: number;
	hour: number;
	/** Days since it was spent. */
	age: number;
	signedBy: string | null;
	/** Cash clipped to a claim that shouldn't pass; 0 for none. */
	bribe: number;
}

/** Claims in a tray: more than anyone gets through. */
export const TRAY_SIZE = 30;
/** Claims right (less TRAY_WRONG_COST for each wrong) for a perfect score. */
export const TRAY_TARGET = 10;
export const TRAY_WRONG_COST = 1.5;
/** Seconds on the clock, from no focus to full focus. */
export const TRAY_SECONDS: readonly [number, number] = [40, 70];
/** The share of claims with something wrong by today's rules, and of the rest that only look wrong. */
const FAULTY_SHARE = 0.45;
const RED_HERRING_SHARE = 0.35;
/** The share of faulty claims with cash clipped to them. */
const BRIBE_SHARE = 0.14;

export const MEAL_PER_HEAD = 40;
export const SIGNATURE_OVER = 200;
export const GIFT_MAX = 50;
export const TAXI_FROM = 20;
export const OLDEST_DAYS = 30;

export interface PaperRule {
	id: string;
	text: string;
	/** Rank from which it can turn up. */
	minRank: number;
	broken: (p: Paper) => boolean;
	/** Change a clean claim so it breaks this rule. */
	breakIt: (p: Paper, rng: () => number) => void;
}

const int = (rng: () => number, min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)];

export const PAPER_RULES: readonly PaperRule[] = [
	{
		id: 'receipt', text: 'No receipt, no money.', minRank: 0,
		broken: (p) => p.receipt === null,
		breakIt: (p) => (p.receipt = null)
	},
	{
		id: 'weekend', text: 'Nothing from a Saturday or Sunday.', minRank: 0,
		broken: (p) => p.weekday >= 5,
		breakIt: (p, rng) => (p.weekday = int(rng, 5, 6))
	},
	{
		id: 'sales', text: 'Nothing for Sales until they return the projector.', minRank: 0,
		broken: (p) => p.dept === 'Sales',
		breakIt: (p) => (p.dept = 'Sales')
	},
	{
		id: 'taxi', text: `Taxis only from ${TAXI_FROM}:00.`, minRank: 0,
		broken: (p) => p.kind === 'taxi' && p.hour < TAXI_FROM,
		breakIt: (p, rng) => {
			become(p, 'taxi', rng);
			p.hour = int(rng, 8, TAXI_FROM - 1);
		}
	},
	{
		id: 'gift', text: `Gifts: ${formatMoney(GIFT_MAX)} at most.`, minRank: 0,
		broken: (p) => p.kind === 'gift' && p.amount > GIFT_MAX,
		breakIt: (p, rng) => {
			become(p, 'gift', rng);
			setAmount(p, int(rng, GIFT_MAX + 4, GIFT_MAX + 90));
		}
	},
	{
		id: 'match', text: 'The claim has to match the receipt.', minRank: 0,
		broken: (p) => p.receipt !== null && p.receipt !== p.amount,
		breakIt: (p, rng) => (p.receipt = Math.max(1, p.amount - pick(rng, [1, 9, 10, 20, 30])))
	},
	{
		id: 'old', text: `Nothing older than ${OLDEST_DAYS} days.`, minRank: 1,
		broken: (p) => p.age > OLDEST_DAYS,
		breakIt: (p, rng) => (p.age = int(rng, OLDEST_DAYS + 1, 90))
	},
	{
		id: 'head', text: `Meals: ${formatMoney(MEAL_PER_HEAD)} a head at most.`, minRank: 1,
		broken: (p) => p.kind === 'meal' && p.amount > MEAL_PER_HEAD * p.heads,
		breakIt: (p, rng) => {
			become(p, 'meal', rng);
			setAmount(p, p.heads * MEAL_PER_HEAD + int(rng, 5, 35));
		}
	},
	{
		id: 'signed', text: `Over ${formatMoney(SIGNATURE_OVER)} needs a signature.`, minRank: 1,
		broken: (p) => p.amount > SIGNATURE_OVER && !p.signedBy,
		breakIt: (p, rng) => {
			become(p, pick(rng, ['hotel', 'supplies'] as const), rng);
			setAmount(p, int(rng, SIGNATURE_OVER + 5, 460));
			p.signedBy = null;
		}
	},
	{
		id: 'self', text: 'Nobody signs their own claim.', minRank: 2,
		broken: (p) => p.signedBy === p.name,
		breakIt: (p) => (p.signedBy = p.name)
	}
];

/** Rules in force at a rank: three to start with, one more every other rung. */
export function ruleCount(rank: number): number {
	return 3 + Math.floor(rank / 2);
}

/** The day's rules in a life, in the order they're listed. */
export function rulesFor(gameId: number, day: number, rank: number): PaperRule[] {
	const rng = seeded(gameId, 'office-rules', day);
	const pool = PAPER_RULES.filter((r) => r.minRank <= rank).map((rule) => ({ rule, at: rng() }));
	const chosen = new Set(pool.sort((a, b) => a.at - b.at).slice(0, ruleCount(rank)).map((x) => x.rule.id));
	return PAPER_RULES.filter((r) => chosen.has(r.id));
}

export function isFaulty(paper: Paper, rules: readonly PaperRule[]): boolean {
	return rules.some((r) => r.broken(paper));
}

// ── Claims ──

const NAMES = [
	'P. Okafor', 'L. Brandt', 'M. Quill', 'S. Iyer', 'D. Marsh', 'R. Tolliver', 'E. Lindqvist', 'J. Pascoe', 'H. Varga',
	'C. Beaumont', 'N. Achebe', 'T. Rusk', 'A. Moreau', 'G. Whitlock', 'F. Dunne', 'Y. Sato'
];
/** The boss, Accounts and HR: filled in when the tray's dealt (`fillOffice`). */
const SIGNERS = ['{voss}', '{dolores}', '{imogen}'];
const DEPTS = ['Accounts', 'Legal', 'Marketing', 'IT', 'Facilities', 'Research', 'HR'];

interface Item {
	what: string;
	note: string;
	/** Amounts it usually comes to (per head for meals). */
	amount: readonly [number, number];
}

const ITEMS: Record<PaperKind, readonly Item[]> = {
	meal: [
		{ what: 'Client lunch', note: 'The client did not come. I went anyway.', amount: [14, 38] },
		{ what: 'Team dinner', note: 'For morale. Morale unchanged.', amount: [16, 40] },
		{ what: 'Working breakfast', note: 'Two croissants were strategic.', amount: [6, 18] },
		{ what: 'Sushi, "negotiations"', note: 'We agreed on more sushi.', amount: [22, 40] },
		{ what: 'Leaving do for Martin', note: 'Martin has since come back.', amount: [12, 34] },
		{ what: 'Pizza for the server room', note: 'The servers did not eat any.', amount: [8, 20] },
		{ what: 'Fondue', note: 'Please do not ask.', amount: [18, 39] }
	],
	taxi: [
		{ what: 'Taxi home', note: 'It was raining on me specifically.', amount: [12, 48] },
		{ what: 'Taxi to the station', note: 'I live next to the station.', amount: [10, 35] },
		{ what: 'Taxi, round trip', note: 'Forgot my badge. Then my shoes.', amount: [20, 64] },
		{ what: 'Taxi with a large plant', note: 'The plant had its own seat.', amount: [18, 55] },
		{ what: 'Water taxi', note: 'It was there.', amount: [25, 80] }
	],
	hotel: [
		{ what: 'Hotel, one night', note: 'The conference was across the road from my house.', amount: [90, 340] },
		{ what: 'Hotel, "the good one"', note: 'The other one had a carpet.', amount: [130, 390] },
		{ what: 'Hotel minibar', note: 'One nut.', amount: [12, 60] },
		{ what: 'Hotel, late check-out', note: 'I was asleep.', amount: [30, 110] }
	],
	supplies: [
		{ what: 'Printer ink', note: 'Costs more than the printer.', amount: [40, 180] },
		{ what: 'Ergonomic chair', note: 'It leans back and judges you.', amount: [120, 420] },
		{ what: 'Eleven staplers', note: 'You know why.', amount: [30, 90] },
		{ what: 'Laminator', note: 'I have laminated the receipt.', amount: [40, 130] },
		{ what: 'Whiteboard pens', note: 'All of them were dry on arrival.', amount: [8, 30] },
		{ what: 'A very small desk fan', note: 'For the very small desk.', amount: [12, 45] },
		{ what: 'Projector', note: 'We already have one, somewhere.', amount: [180, 460] }
	],
	gift: [
		{ what: 'Flowers for a client', note: 'He is allergic, it turns out.', amount: [15, 50] },
		{ what: 'Novelty mug', note: 'It says WORLD\'S OKAYEST AUDITOR.', amount: [8, 22] },
		{ what: 'Fruit basket', note: 'Mostly melon.', amount: [18, 50] },
		{ what: 'Get well card and grapes', note: 'I ate the grapes on the way.', amount: [6, 24] },
		{ what: 'Bottle of something', note: 'For a birthday. Possibly mine.', amount: [14, 50] }
	]
};

function setAmount(p: Paper, amount: number): void {
	const matched = p.receipt === p.amount;
	p.amount = amount;
	if (matched) p.receipt = amount;
	// Anything big is signed for, unless a rule's being broken after this
	if (amount > SIGNATURE_OVER && !p.signedBy) p.signedBy = SIGNERS[p.id % SIGNERS.length];
}

/** Make it a claim of `kind`, clean by every rule. */
function become(p: Paper, kind: PaperKind, rng: () => number): void {
	const item = pick(rng, ITEMS[kind]);
	p.kind = kind;
	p.what = item.what;
	p.note = item.note;
	p.heads = kind === 'meal' ? int(rng, 1, 6) : 1;
	p.hour = kind === 'taxi' ? int(rng, TAXI_FROM, 23) : kind === 'meal' ? int(rng, 8, 21) : int(rng, 8, 18);
	setAmount(p, int(rng, item.amount[0], item.amount[1]) * p.heads);
}

/** A claim: clean, broken by one of today's rules, or odd in a way nobody minds today. */
export function dealPaper(id: number, rules: readonly PaperRule[], rank: number, rng: () => number): Paper {
	const p: Paper = {
		id, name: pick(rng, NAMES), dept: pick(rng, DEPTS), kind: 'meal', what: '', note: '',
		amount: 0, receipt: 0, heads: 1, weekday: int(rng, 0, 4), hour: 9, age: int(rng, 1, OLDEST_DAYS - 2),
		signedBy: rng() < 0.25 ? pick(rng, SIGNERS) : null, bribe: 0
	};
	become(p, pick(rng, ['meal', 'taxi', 'hotel', 'supplies', 'gift'] as const), rng);
	const idle = PAPER_RULES.filter((r) => !rules.includes(r));
	if (rng() < FAULTY_SHARE) pick(rng, rules).breakIt(p, rng);
	else if (idle.length > 0 && rng() < RED_HERRING_SHARE) pick(rng, idle).breakIt(p, rng);
	if (isFaulty(p, rules) && rng() < BRIBE_SHARE) p.bribe = int(rng, 2, 5) * 10 * (1 + Math.floor(rank / 2));
	return p;
}

export function dealTray(rules: readonly PaperRule[], rank: number, rng: () => number): Paper[] {
	return Array.from({ length: TRAY_SIZE }, (_, i) => dealPaper(i, rules, rank, rng));
}

export function traySeconds(focus: number): number {
	return Math.round(TRAY_SECONDS[0] + ((TRAY_SECONDS[1] - TRAY_SECONDS[0]) * focus) / 100);
}

export interface TrayMark {
	right: number;
	wrong: number;
	/** 0-1. */
	score: number;
	/** Cash that came with claims you let through. */
	bribes: number;
	bribeCount: number;
}

/** Mark the pile: `approved[i]` is your call on claim i; the rest you never got to. */
export function markTray(papers: readonly Paper[], rules: readonly PaperRule[], approved: readonly boolean[]): TrayMark {
	const mark = { right: 0, wrong: 0, bribes: 0, bribeCount: 0 };
	approved.slice(0, papers.length).forEach((yes, i) => {
		const p = papers[i];
		if (yes !== isFaulty(p, rules)) mark.right++;
		else mark.wrong++;
		if (yes && p.bribe > 0) {
			mark.bribes += p.bribe;
			mark.bribeCount++;
		}
	});
	const score = Math.max(0, Math.min(1, (mark.right - mark.wrong * TRAY_WRONG_COST) / TRAY_TARGET));
	return { ...mark, score };
}

/** "Tue 14:00, 3 days ago" */
export function paperWhen(p: Paper): string {
	return `${WEEKDAYS[p.weekday].short} ${String(p.hour).padStart(2, '0')}:00, ${p.age} ${p.age === 1 ? 'day' : 'days'} ago`;
}
