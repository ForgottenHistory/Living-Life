/**
 * Banking and credit: a savings account that pays interest, a credit score,
 * and a credit line you can borrow on. Tunables and pure helpers, shared by
 * client and server (`financeService` does the settling).
 *
 * Everything weekly is settled on Mondays, like rent: savings interest,
 * dividends on shares, and the credit line's interest and minimum payment.
 * A game year is four seasons (`WEEKS_PER_YEAR`), so yearly rates are shown
 * as players know them and divided by that.
 */
import { DAYS_PER_WEEK } from './clock';
import { getHome } from './homes';
import { jobFor } from './jobs';
import { WEEKS_PER_YEAR } from './stocks';

/** Savings interest, as a yearly rate (paid weekly on the balance). */
export const SAVINGS_APY = 0.04;

/** The credit line's minimum weekly payment: a share of what you owe, at least a floor. */
export const MIN_PAYMENT_RATE = 0.05;
export const MIN_PAYMENT_FLOOR = 25;

/** Added to what you owe each week the minimum payment isn't made. */
export const LATE_FEE = 35;

/** Missed payments in a row before the debt goes to collections. */
export const COLLECTIONS_AFTER = 3;

/** What collections does to your name (underworld.ts reputation, standing). */
export const COLLECTIONS_STANDING = -8;

/** The score's range, like the real thing. */
export const SCORE_MIN = 300;
export const SCORE_MAX = 850;

/** Where every score starts: a thin file. */
export const SCORE_BASE = 600;
/** Each week of history adds this, up to SCORE_HISTORY_MAX. */
export const SCORE_PER_WEEK = 5;
export const SCORE_HISTORY_MAX = 60;
/** Each on-time payment (rent or the credit line) adds this, up to SCORE_ON_TIME_MAX. */
export const SCORE_PER_ON_TIME = 6;
export const SCORE_ON_TIME_MAX = 150;
/** Each missed payment takes this off. */
export const SCORE_PER_MISSED = 40;
/** A steady job, and each rank above entry. */
export const SCORE_EMPLOYED = 30;
export const SCORE_PER_RANK = 10;
/** Rent owed right now, and having no home at all. */
export const SCORE_RENT_OWED = 50;
export const SCORE_HOMELESS = 70;
/** Each arrest on record, up to SCORE_RECORD_MAX. */
export const SCORE_PER_ARREST = 15;
export const SCORE_RECORD_MAX = 90;
/** Using all of your credit line takes this much off (scaled by how much you use). */
export const SCORE_UTILISATION = 80;

export interface CreditTier {
	id: 'poor' | 'fair' | 'good' | 'very-good' | 'excellent';
	label: string;
	/** Lowest score in the tier. */
	from: number;
	/** Yearly interest on the credit line. */
	apr: number;
	/** Credit line before your pay is counted. */
	baseLimit: number;
	/** Weeks of your pay added to the line. */
	payWeeks: number;
}

/** Lowest first. */
export const CREDIT_TIERS: readonly CreditTier[] = [
	{ id: 'poor', label: 'Poor', from: SCORE_MIN, apr: 0.36, baseLimit: 300, payWeeks: 0.5 },
	{ id: 'fair', label: 'Fair', from: 580, apr: 0.24, baseLimit: 1500, payWeeks: 1 },
	{ id: 'good', label: 'Good', from: 670, apr: 0.16, baseLimit: 5000, payWeeks: 2 },
	{ id: 'very-good', label: 'Very good', from: 740, apr: 0.11, baseLimit: 15000, payWeeks: 3 },
	{ id: 'excellent', label: 'Excellent', from: 800, apr: 0.08, baseLimit: 40000, payWeeks: 4 }
];

/** What the score reads from the life. */
export interface CreditInputs {
	day: number;
	jobId: string | null;
	jobRank: number;
	homeId: string | null;
	rentOwed: number;
	criminalRecord: number;
	loanBalance: number;
	creditOnTime: number;
	creditMissed: number;
}

/** One thing moving your score, for the breakdown. */
export interface ScoreFactor {
	label: string;
	points: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Week number of a day: week 1 is days 1-7 (each starts on a Monday). */
export function weekOf(day: number): number {
	return Math.floor((day - 1) / DAYS_PER_WEEK) + 1;
}

/** The Monday a week starts on. */
export function weekStartDay(week: number): number {
	return (week - 1) * DAYS_PER_WEEK + 1;
}

/** What the job you hold pays in a full week, or 0 unemployed. */
export function weeklyPay(game: { jobId: string | null; jobRank?: number | null }): number {
	const job = jobFor(game);
	if (!job) return 0;
	return round(job.hourlyPay * (job.shift.end - job.shift.start) * job.workdays.length);
}

function tierFor(score: number): CreditTier {
	let tier = CREDIT_TIERS[0];
	for (const t of CREDIT_TIERS) if (score >= t.from) tier = t;
	return tier;
}

/** Everything about your score but what you've borrowed (which can't shrink the line it's measured against). */
function baseFactors(game: CreditInputs): ScoreFactor[] {
	const factors: ScoreFactor[] = [{ label: 'Starting score', points: SCORE_BASE }];
	const weeks = weekOf(game.day) - 1;
	if (weeks > 0) factors.push({ label: 'Length of history', points: Math.min(SCORE_HISTORY_MAX, weeks * SCORE_PER_WEEK) });
	if (game.creditOnTime > 0) {
		factors.push({ label: `${game.creditOnTime} on-time payments`, points: Math.min(SCORE_ON_TIME_MAX, game.creditOnTime * SCORE_PER_ON_TIME) });
	}
	if (game.creditMissed > 0) factors.push({ label: `${game.creditMissed} missed payments`, points: -game.creditMissed * SCORE_PER_MISSED });
	const job = jobFor(game);
	if (job) factors.push({ label: 'Steady income', points: SCORE_EMPLOYED + job.rank * SCORE_PER_RANK });
	if (game.rentOwed > 0) factors.push({ label: 'Rent overdue', points: -SCORE_RENT_OWED });
	if (!getHome(game.homeId)) factors.push({ label: 'No fixed address', points: -SCORE_HOMELESS });
	if (game.criminalRecord > 0) {
		factors.push({ label: 'Criminal record', points: -Math.min(SCORE_RECORD_MAX, game.criminalRecord * SCORE_PER_ARREST) });
	}
	return factors;
}

const clampScore = (n: number) => Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(n)));

/** How much the bank will lend you in all. */
export function creditLimit(game: CreditInputs): number {
	const before = clampScore(baseFactors(game).reduce((s, f) => s + f.points, 0));
	const tier = tierFor(before);
	return Math.round(tier.baseLimit + tier.payWeeks * weeklyPay(game));
}

export interface CreditReport {
	score: number;
	tier: CreditTier;
	factors: ScoreFactor[];
	limit: number;
	/** What you can still borrow. */
	available: number;
	/** Interest per week on what you owe. */
	weeklyRate: number;
}

/** Your score, its tier and what's behind it, and what you can borrow. */
export function creditReport(game: CreditInputs): CreditReport {
	const factors = baseFactors(game);
	const limit = creditLimit(game);
	if (game.loanBalance > 0) {
		const used = Math.min(1, game.loanBalance / Math.max(1, limit));
		factors.push({ label: `Using ${Math.round(used * 100)}% of your credit`, points: -Math.round(used * SCORE_UTILISATION) });
	}
	const score = clampScore(factors.reduce((s, f) => s + f.points, 0));
	const tier = tierFor(score);
	return {
		score,
		tier,
		factors,
		limit,
		available: Math.max(0, round(limit - game.loanBalance)),
		weeklyRate: tier.apr / WEEKS_PER_YEAR
	};
}

/** The minimum payment due on `balance` (all of it when it's small). */
export function minimumPayment(balance: number): number {
	if (balance <= 0) return 0;
	return round(Math.min(balance, Math.max(MIN_PAYMENT_FLOOR, balance * MIN_PAYMENT_RATE)));
}

/** A week's interest on savings. */
export function savingsInterest(balance: number): number {
	return round(Math.max(0, balance) * (SAVINGS_APY / WEEKS_PER_YEAR));
}

/** "4.0%" for a yearly rate. */
export function rateLabel(rate: number): string {
	return `${(rate * 100).toFixed(1)}%`;
}

/** Feed kinds that are about money: the app's statement. */
export const MONEY_KINDS: readonly string[] = ['rent', 'market', 'lottery', 'bank', 'credit', 'business', 'property', 'casino', 'transport', 'hopium', 'scam'];
