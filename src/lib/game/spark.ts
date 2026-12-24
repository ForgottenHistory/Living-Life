/**
 * Spark's business model: everything a real dating app does to get your
 * money. A free tier with a daily swipe limit and ads, three paid tiers that
 * renew by themselves every week (or every four), Super Likes, Boosts,
 * Rewind, and a Likes You list you can only see if you pay. Tunables and pure
 * helpers, shared by client and server; the service is `datingService`.
 *
 * The match chance itself stays hidden from the player (by the user's
 * choice): these only add to it.
 */
import { DAYS_PER_WEEK, MINUTES_PER_DAY, MINUTES_PER_HOUR } from './clock';
import { matchChance } from './apps';
import { absMinutes } from './jobs';

export type SparkTierId = 'free' | 'plus' | 'gold' | 'platinum';

export interface SparkTier {
	id: SparkTierId;
	name: string;
	/** Price per week of the 1-week plan (0 = free). */
	weekly: number;
	/** Swipes a day, likes and passes alike (null = unlimited). Super Likes don't count. */
	dailySwipes: number | null;
	/** Super Likes that come with the plan each week. */
	superLikesPerWeek: number;
	/** Boosts added each week paid for. */
	boostsPerWeek: number;
	/** Undo your last pass. */
	rewind: boolean;
	/** See who liked you (and match with them straight away). */
	likesYou: boolean;
	/** Your likes are shown first: a better chance they match. */
	priority: boolean;
	/** Every AD_EVERY swipes, an upsell to sit through. */
	ads: boolean;
	/** The selling points the store lists. */
	perks: readonly string[];
}

export const FREE_TIER: SparkTier = {
	id: 'free',
	name: 'Spark Free',
	weekly: 0,
	dailySwipes: 20,
	superLikesPerWeek: 1,
	boostsPerWeek: 0,
	rewind: false,
	likesYou: false,
	priority: false,
	ads: true,
	perks: []
};

/** The paid tiers, cheapest first. Each has everything the one before it has. */
export const SPARK_TIERS: readonly SparkTier[] = [
	{
		id: 'plus',
		name: 'Spark Plus',
		weekly: 15,
		dailySwipes: null,
		superLikesPerWeek: 3,
		boostsPerWeek: 0,
		rewind: true,
		likesYou: false,
		priority: false,
		ads: false,
		perks: ['Unlimited swipes', 'Rewind your last pass', '3 Super Likes a week', 'No ads']
	},
	{
		id: 'gold',
		name: 'Spark Gold',
		weekly: 30,
		dailySwipes: null,
		superLikesPerWeek: 5,
		boostsPerWeek: 1,
		rewind: true,
		likesYou: true,
		priority: false,
		ads: false,
		perks: ['Everything in Plus', 'See who likes you', '5 Super Likes a week', '1 Boost a week']
	},
	{
		id: 'platinum',
		name: 'Spark Platinum',
		weekly: 50,
		dailySwipes: null,
		superLikesPerWeek: 5,
		boostsPerWeek: 1,
		rewind: true,
		likesYou: true,
		priority: true,
		ads: false,
		perks: ['Everything in Gold', 'Priority Likes: your likes are seen first']
	}
];

export function sparkTier(id: string | null | undefined): SparkTier {
	return SPARK_TIERS.find((t) => t.id === id) ?? FREE_TIER;
}

/** Plan lengths on offer; the longer one costs less a week. */
export const SPARK_PLANS = [
	{ weeks: 1, discount: 0 },
	{ weeks: 4, discount: 0.25 }
] as const;

export function isPlanWeeks(weeks: unknown): weeks is number {
	return SPARK_PLANS.some((p) => p.weeks === weeks);
}

/** New members' first payment is this much off. */
export const INTRO_DISCOUNT = 0.5;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a plan costs per renewal (no intro offer). */
export function planPrice(tier: SparkTier, weeks: number): number {
	const plan = SPARK_PLANS.find((p) => p.weeks === weeks) ?? SPARK_PLANS[0];
	return round2(tier.weekly * plan.weeks * (1 - plan.discount));
}

/** What the first payment costs: the intro offer if it hasn't been used. */
export function firstPayment(tier: SparkTier, weeks: number, introUsed: boolean): number {
	const price = planPrice(tier, weeks);
	return introUsed ? price : round2(price * (1 - INTRO_DISCOUNT));
}

/** Super Likes and Boosts sold one-off, on top of any plan. */
export const SPARK_PACKS = [
	{ id: 'super-1', kind: 'superLike', count: 1, price: 3 },
	{ id: 'super-5', kind: 'superLike', count: 5, price: 12 },
	{ id: 'super-15', kind: 'superLike', count: 15, price: 30 },
	{ id: 'boost-1', kind: 'boost', count: 1, price: 6 },
	{ id: 'boost-5', kind: 'boost', count: 5, price: 24 }
] as const;

export type SparkPack = (typeof SPARK_PACKS)[number];

export function getPack(id: string): SparkPack | null {
	return SPARK_PACKS.find((p) => p.id === id) ?? null;
}

/** Added to a like's match chance when it's a Super Like. */
export const SUPER_LIKE_BONUS = 0.3;
/** Added by Platinum's Priority Likes. */
export const PRIORITY_BONUS = 0.1;
/** Added while a Boost is running. */
export const BOOST_MATCH_BONUS = 0.15;
/** Bonuses can take a like this far (a plain like stops at MATCH_MAX_CHANCE). */
export const BOOSTED_MAX_CHANCE = 0.95;
/** Game minutes a Boost runs for. */
export const BOOST_MINUTES = 60;
/**
 * Starting a Boost shows you to everyone in your deck at once: each likes you
 * at your match chance × this.
 */
export const BOOST_ADMIRER_SHARE = 0.5;
/** Without a Boost, each person in your deck likes you at your match chance × this, per day… */
export const ADMIRER_DAILY_RATE = 0.25;
/** …but all of them together at most your match chance × this, so a big library doesn't mean a like every few hours. */
export const ADMIRERS_PER_DAY = 2;

/** Chance per day that one of `people` who could like you does. */
export function admirerChance(matchChance: number, people: number): number {
	return matchChance * Math.min(ADMIRER_DAILY_RATE, ADMIRERS_PER_DAY / Math.max(1, people));
}
/** A free account sits through an upsell every this many swipes. */
export const AD_EVERY = 6;

/** A like's chance of matching with everything that's on it. */
export function sparkMatchChance(
	game: Parameters<typeof matchChance>[0],
	{ superLike, priority, boosted }: { superLike: boolean; priority: boolean; boosted: boolean }
): number {
	const base = matchChance(game);
	const bonus = (superLike ? SUPER_LIKE_BONUS : 0) + (priority ? PRIORITY_BONUS : 0) + (boosted ? BOOST_MATCH_BONUS : 0);
	return bonus > 0 ? Math.min(BOOSTED_MAX_CHANCE, base + bonus) : base;
}

/** Spark's week (Monday to Sunday), for the weekly Super Likes. Week 1 is days 1-7. */
export function sparkWeek(day: number): number {
	return Math.floor((day - 1) / DAYS_PER_WEEK) + 1;
}

/** Minutes until the daily swipes come back (midnight). */
export function minutesUntilSwipesReset(hour: number, minute: number): number {
	return MINUTES_PER_DAY - (hour * MINUTES_PER_HOUR + minute);
}

/** Minutes left on a Boost (0 = none running). */
export function boostMinutesLeft(game: { day: number; hour: number; minute: number; sparkBoostUntil: number }): number {
	return Math.max(0, game.sparkBoostUntil - absMinutes(game.day, game.hour, game.minute));
}
