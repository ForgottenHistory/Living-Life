/**
 * Owning a business: the late-game money engine. A few of the city's places
 * can be bought outright (`BUSINESSES`, keyed by their location id); each
 * week the business catch-up settles takings minus costs into your money.
 * The owner's levers (price level, upgrades, staff, managing shifts) and the
 * city around it (events at the place, the daily news, your skill) move the
 * takings. Pure and shared by client and server, so the panel can show this
 * week's projection with the same sums the settlement uses.
 */
import { DAYS_PER_WEEK, HOURS_PER_DAY, MINUTES_PER_HOUR } from './clock';
import { getLocation, isOpenAt } from './city';
import { CITY_EVENTS, occurrenceDay } from './events';
import { newsEffect, seeded, type NewsEffect } from './news';
import { REALTY_LOCATION_ID } from './homes';
import { levelFor, parseSkills, type SkillId } from './skills';

export interface BusinessDef {
	/** The location id: the place itself is the business. */
	id: string;
	price: number;
	/** Takings in a normal week at normal prices, fully staffed, reputation 50. */
	weeklyRevenue: number;
	/** Cost of what's sold (food, drink) as a share of takings at normal prices. */
	goodsRate: number;
	/** Rent, utilities, licences: a fixed cost per week. */
	overheads: number;
	/** Staff it takes to run properly; fewer and it serves fewer people. */
	staffNeeded: number;
	/** A hired hand's base weekly wage here. */
	baseWage: number;
	/** The skill that makes the owner better at running it (and that managing trains). */
	skill: SkillId;
	/** How the day's news changes takings, times the usual. */
	news: Partial<Record<NewsEffect, number>>;
	/** The listing's line. */
	pitch: string;
}

export const BUSINESSES: readonly BusinessDef[] = [
	{
		id: 'cafe',
		price: 85000,
		weeklyRevenue: 6500,
		goodsRate: 0.35,
		overheads: 1200,
		staffNeeded: 2,
		baseWage: 450,
		skill: 'cooking',
		news: { heatwave: 0.9, rain: 1.15, strike: 0.9 },
		pitch: 'A steady neighbourhood earner: the morning rush pays the bills, the rest is up to you.'
	},
	{
		id: 'ramen',
		price: 110000,
		weeklyRevenue: 8500,
		goodsRate: 0.33,
		overheads: 1500,
		staffNeeded: 2,
		baseWage: 500,
		skill: 'cooking',
		news: { heatwave: 0.8, rain: 1.2, strike: 0.9 },
		pitch: 'Twelve stools and a queue out the door. A good cook behind the counter makes all the difference.'
	},
	{
		id: 'bar',
		price: 160000,
		weeklyRevenue: 12000,
		goodsRate: 0.3,
		overheads: 2500,
		staffNeeded: 3,
		baseWage: 550,
		skill: 'charisma',
		news: { heatwave: 1.2, rain: 0.9, strike: 0.85 },
		pitch: 'A basement bar with a loyal crowd and a licence till two. The owner behind the counter is half the draw.'
	},
	{
		id: 'club',
		price: 400000,
		weeklyRevenue: 28000,
		goodsRate: 0.3,
		overheads: 10000,
		staffNeeded: 6,
		baseWage: 700,
		skill: 'charisma',
		news: { heatwave: 1.15, rain: 0.9, strike: 0.75 },
		pitch: 'The city\'s biggest night out, for whoever can afford the keys. Huge takings, huge bills.'
	}
];

export type PriceLevelId = 'cheap' | 'normal' | 'premium';

/** Price levels: how many come (customers) and what each pays (price), times normal. */
export const PRICE_LEVELS: readonly { id: PriceLevelId; label: string; customers: number; price: number; reputation: number; blurb: string }[] = [
	{ id: 'cheap', label: 'Cheap', customers: 1.3, price: 0.8, reputation: 6, blurb: 'More people, thin margins; word gets round' },
	{ id: 'normal', label: 'Normal', customers: 1, price: 1, reputation: 2, blurb: 'The going rate' },
	{ id: 'premium', label: 'Premium', customers: 0.6, price: 1.4, reputation: -3, blurb: 'Fewer, richer customers; needs a place worth it' }
];

export type UpgradeId = 'renovation' | 'equipment' | 'marketing';

/** Upgrades, each bought once per business; cost is a share of the business's price. */
export const UPGRADES: readonly { id: UpgradeId; label: string; costShare: number; blurb: string }[] = [
	{ id: 'renovation', label: 'Renovation', costShare: 0.15, blurb: '+5% takings; premium prices draw far more people, and keep your name' },
	{ id: 'equipment', label: 'Better equipment', costShare: 0.1, blurb: 'Faster service (+5% customers), less waste (goods cost −15%)' },
	{ id: 'marketing', label: 'Marketing push', costShare: 0.06, blurb: '+10% customers' }
];

export const RENOVATION_REVENUE = 1.05;
/** With a renovation, premium prices draw this much more (customers, added). */
export const RENOVATION_PREMIUM_CUSTOMERS = 0.15;
/** …and premium no longer costs reputation (added to its weekly change). */
export const RENOVATION_PREMIUM_REPUTATION = 4;
export const EQUIPMENT_CUSTOMERS = 1.05;
export const EQUIPMENT_GOODS = 0.85;
export const MARKETING_CUSTOMERS = 1.1;

/** Hours it takes to buy or sell a business (the paperwork). */
export const BUY_BUSINESS_HOURS = 1;
/** Selling: this share of the price, scaled by reputation… */
export const SALE_SHARE = 0.7;
/** …from this much at reputation 0 to this plus REPUTATION_SALE_SPAN at 100. */
export const SALE_REPUTATION_BASE = 0.8;
export const SALE_REPUTATION_SPAN = 0.4;
/** Share of what upgrades cost that a buyer pays you back. */
export const UPGRADE_RESALE = 0.5;

export const REPUTATION_START = 50;
/** Customers times this at reputation 0, up by REPUTATION_SPAN at 100. */
export const REPUTATION_BASE = 0.7;
export const REPUTATION_SPAN = 0.6;
/** Weekly reputation change per point of staff performance away from 50. */
export const REPUTATION_PER_PERFORMANCE = 0.1;
export const REPUTATION_UNDERSTAFFED = -4;
/** Managing at least this many hours in a week shows (reputation). */
export const REPUTATION_MANAGED_HOURS = 6;
export const REPUTATION_MANAGED = 2;

/** Understaffed: customers times this with nobody, up to 1 when fully staffed. */
export const STAFF_FLOOR = 0.4;
/** Staff performance: takings times this at 0, plus STAFF_PERFORMANCE_SPAN at 100. */
export const STAFF_PERFORMANCE_BASE = 0.85;
export const STAFF_PERFORMANCE_SPAN = 0.3;

/** Your skill: takings up this much per level of the business's skill. */
export const SKILL_REVENUE_PER_LEVEL = 0.03;

/** Managing: each hour adds this share to the week's takings, times (1 + skill level × MANAGE_SKILL_FACTOR)… */
export const MANAGE_BOOST_PER_HOUR = 0.02;
export const MANAGE_SKILL_FACTOR = 0.1;
/** …up to this much (there's only so much one owner can do in a week). */
export const MANAGE_BOOST_MAX = 0.5;
export const MANAGE_DURATIONS_HOURS = [2, 4, 6] as const;
export const MANAGE_XP_PER_HOUR = 6;

/** Events at the place: each extra crowd-hour (crowd − 1 for an hour) adds this share of an open hour's takings. */
export const EVENT_REVENUE_WEIGHT = 1;

/** Applicants for a job there each week (a notice in the window draws a few people). */
export const APPLICANTS_PER_WEEK = 4;
/** A new hire's performance, rolled between these. */
export const STAFF_PERFORMANCE_MIN = 30;
export const STAFF_PERFORMANCE_MAX = 95;
/** Their asking wage: base wage times this at performance 0, plus WAGE_PERFORMANCE_SPAN at 100. */
export const WAGE_BASE = 0.8;
export const WAGE_PERFORMANCE_SPAN = 0.5;
/** Weekly drift in a staff member's performance, ± this. */
export const STAFF_DRIFT = 4;
/** Below this, they may walk out (STAFF_QUIT_CHANCE a week). */
export const STAFF_QUIT_PERFORMANCE = 25;
export const STAFF_QUIT_CHANCE = 0.5;
/** Staff drama: chance a week that one asks for a raise of RAISE_SHARE of their wage. */
export const RAISE_ASK_CHANCE = 0.12;
export const RAISE_SHARE = 0.15;
export const RAISE_GIVEN_PERFORMANCE = 8;
export const RAISE_REFUSED_PERFORMANCE = 10;

/** A sale or a week's result this big either way goes to the feed as good/bad rather than neutral. */
export const WEEK_TONE_THRESHOLD = 0;

export function getBusiness(id: string | null | undefined): BusinessDef | null {
	return BUSINESSES.find((b) => b.id === id) ?? null;
}

export function businessName(id: string): string {
	return getLocation(id).name;
}

export function getPriceLevel(id: string) {
	return PRICE_LEVELS.find((p) => p.id === id) ?? PRICE_LEVELS[1];
}

export function getUpgrade(id: string) {
	return UPGRADES.find((u) => u.id === id) ?? null;
}

export function upgradeCost(def: BusinessDef, upgradeId: UpgradeId): number {
	return Math.round(def.price * (getUpgrade(upgradeId)?.costShare ?? 0));
}

/** Where a business can be bought or sold: at the estate agent, or at the place itself. */
export function canDealHere(def: BusinessDef, locationId: string): boolean {
	return locationId === REALTY_LOCATION_ID || locationId === def.id;
}

export function parseUpgrades(json: string | null | undefined): UpgradeId[] {
	try {
		const raw = JSON.parse(json ?? '[]');
		return Array.isArray(raw) ? raw.filter((u): u is UpgradeId => UPGRADES.some((x) => x.id === u)) : [];
	} catch {
		return [];
	}
}

export function parseOwned(json: string | null | undefined): string[] {
	try {
		const raw = JSON.parse(json ?? '[]');
		return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string' && getBusiness(id) !== null) : [];
	} catch {
		return [];
	}
}

/** The Monday after `day` (day 1 is a Monday): when a business bought that day is first settled. */
export function nextMondayAfter(day: number): number {
	return day + (DAYS_PER_WEEK - ((day - 1) % DAYS_PER_WEEK));
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const cents = (n: number) => Math.round(n * 100) / 100;

/** What a buyer pays you for it now: a share of the price by reputation, plus some of the upgrades, less what it owes. */
export function saleValue(def: BusinessDef, state: { reputation: number; upgradeSpend: number; owed: number }): number {
	const share = SALE_SHARE * (SALE_REPUTATION_BASE + (SALE_REPUTATION_SPAN * clamp(state.reputation, 0, 100)) / 100);
	return cents(def.price * share + state.upgradeSpend * UPGRADE_RESALE - state.owed);
}

/**
 * How much busier events make the place over the 7 days from `start`: 1 plus
 * the extra crowd-hours (crowd − 1 for each hour an event is on) over the
 * hours it's open, times EVENT_REVENUE_WEIGHT.
 */
export function eventFactor(def: BusinessDef, start: number): number {
	const place = getLocation(def.id);
	const events = CITY_EVENTS.filter((e) => e.locationId === def.id);
	let open = 0;
	let extra = 0;
	for (let d = start; d < start + DAYS_PER_WEEK; d++) {
		for (let h = 0; h < HOURS_PER_DAY; h++) {
			if (!isOpenAt(place, h)) continue;
			open++;
			const crowd = Math.max(1, ...events.filter((e) => occurrenceDay(e, d, h) !== null).map((e) => e.crowd));
			extra += crowd - 1;
		}
	}
	return open === 0 ? 1 : 1 + (EVENT_REVENUE_WEIGHT * extra) / open;
}

/** The daily news over the 7 days from `start`, averaged: a heatwave fills the bar and empties the ramen shop. */
export function newsFactor(def: BusinessDef, gameId: number, start: number): number {
	let total = 0;
	for (let d = start; d < start + DAYS_PER_WEEK; d++) {
		const effect = newsEffect(gameId, d);
		total += effect ? (def.news[effect] ?? 1) : 1;
	}
	return total / DAYS_PER_WEEK;
}

export interface StaffForWeek {
	wage: number;
	performance: number;
	sinceDay: number;
}

export interface WeekInput {
	def: BusinessDef;
	gameId: number;
	/** First day of the week (a Monday). */
	start: number;
	boughtDay: number;
	priceLevel: string;
	upgrades: UpgradeId[];
	reputation: number;
	managedMinutes: number;
	staff: StaffForWeek[];
	/** The owner's skills JSON (games.skills). */
	skills: string | null;
}

export interface WeekResult {
	revenue: number;
	goods: number;
	overheads: number;
	wages: number;
	profit: number;
	/** Days of the week you owned it (a first week is part of one). */
	days: number;
	/** The week's factors, for the panel. */
	factors: { customers: number; staffing: number; events: number; news: number; manage: number; skill: number };
	/** Reputation's change over the week. */
	reputationChange: number;
}

/** Days of the week from `start` that someone since `since` was there for. */
function daysIn(start: number, since: number): number {
	return clamp(start + DAYS_PER_WEEK - Math.max(start, since), 0, DAYS_PER_WEEK);
}

/** Manage boost for the week: MANAGE_BOOST_PER_HOUR an hour, more with skill, up to MANAGE_BOOST_MAX. */
export function manageBoost(def: BusinessDef, managedMinutes: number, skills: string | null): number {
	const level = levelFor(parseSkills(skills)[def.skill] ?? 0);
	return Math.min(MANAGE_BOOST_MAX, (managedMinutes / MINUTES_PER_HOUR) * MANAGE_BOOST_PER_HOUR * (1 + level * MANAGE_SKILL_FACTOR));
}

/** The week's takings and costs. The settlement and the panel's projection both use it. */
export function weekResult(input: WeekInput): WeekResult {
	const { def, upgrades } = input;
	const days = daysIn(input.start, input.boughtDay);
	const share = days / DAYS_PER_WEEK;
	const level = getPriceLevel(input.priceLevel);
	const renovated = upgrades.includes('renovation');

	const staff = input.staff.filter((s) => daysIn(input.start, s.sinceDay) > 0);
	const staffing = STAFF_FLOOR + (1 - STAFF_FLOOR) * Math.min(1, staff.length / def.staffNeeded);
	const avgPerformance = staff.length > 0 ? staff.reduce((t, s) => t + s.performance, 0) / staff.length : 0;
	const performance = STAFF_PERFORMANCE_BASE + (STAFF_PERFORMANCE_SPAN * avgPerformance) / 100;

	let customers = level.customers + (renovated && level.id === 'premium' ? RENOVATION_PREMIUM_CUSTOMERS : 0);
	customers *= REPUTATION_BASE + (REPUTATION_SPAN * clamp(input.reputation, 0, 100)) / 100;
	if (upgrades.includes('equipment')) customers *= EQUIPMENT_CUSTOMERS;
	if (upgrades.includes('marketing')) customers *= MARKETING_CUSTOMERS;

	const events = eventFactor(def, input.start);
	const news = newsFactor(def, input.gameId, input.start);
	const manage = manageBoost(def, input.managedMinutes, input.skills);
	const skill = 1 + SKILL_REVENUE_PER_LEVEL * levelFor(parseSkills(input.skills)[def.skill] ?? 0);

	// Served: what comes in, times how well it's staffed and run
	const served = def.weeklyRevenue * customers * staffing * events * news * share;
	const revenue = served * level.price * performance * skill * (1 + manage) * (renovated ? RENOVATION_REVENUE : 1);
	const goods = served * def.goodsRate * (upgrades.includes('equipment') ? EQUIPMENT_GOODS : 1);
	const overheads = def.overheads * share;
	const wages = staff.reduce((t, s) => t + (s.wage * daysIn(input.start, s.sinceDay)) / DAYS_PER_WEEK, 0);

	let reputationChange = level.reputation + (renovated && level.id === 'premium' ? RENOVATION_PREMIUM_REPUTATION : 0);
	if (staff.length > 0) reputationChange += (avgPerformance - 50) * REPUTATION_PER_PERFORMANCE;
	if (staff.length < def.staffNeeded) reputationChange += REPUTATION_UNDERSTAFFED;
	if (input.managedMinutes >= REPUTATION_MANAGED_HOURS * MINUTES_PER_HOUR) reputationChange += REPUTATION_MANAGED;
	reputationChange *= share;

	return {
		revenue: cents(revenue),
		goods: cents(goods),
		overheads: cents(overheads),
		wages: cents(wages),
		profit: cents(revenue - goods - overheads - wages),
		days,
		factors: { customers, staffing, events, news, manage, skill },
		reputationChange: Math.round(reputationChange * 10) / 10
	};
}

export function clampReputation(r: number): number {
	return clamp(Math.round(r * 10) / 10, 0, 100);
}

/** Reputation as a word, for the panel and the profile. */
export function reputationWord(r: number): string {
	if (r >= 85) return 'the talk of the town';
	if (r >= 65) return 'well liked';
	if (r >= 40) return 'decent';
	if (r >= 20) return 'struggling';
	return 'notorious';
}

export interface Applicant {
	characterId: number;
	performance: number;
	wage: number;
}

/**
 * Who answers the job notice this week: APPLICANTS_PER_WEEK of the
 * candidates (seeded per life, business and week, so a reload shows the same
 * people), each with a performance and an asking wage of their own.
 */
export function applicantsFor(def: BusinessDef, gameId: number, day: number, candidates: number[]): Applicant[] {
	const week = Math.floor((day - 1) / DAYS_PER_WEEK);
	const rand = seeded('applicants', gameId, def.id, week);
	const pool = [...candidates].sort((a, b) => a - b);
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, APPLICANTS_PER_WEEK).map((characterId) => {
		const r = seeded('applicant', gameId, def.id, week, characterId);
		const performance = Math.round(STAFF_PERFORMANCE_MIN + r() * (STAFF_PERFORMANCE_MAX - STAFF_PERFORMANCE_MIN));
		const wage = Math.round((def.baseWage * (WAGE_BASE + (WAGE_PERFORMANCE_SPAN * performance) / 100)) / 5) * 5;
		return { characterId, performance, wage };
	});
}

/** A staff member's performance as a word. */
export function staffWord(performance: number): string {
	if (performance >= 85) return 'excellent';
	if (performance >= 65) return 'reliable';
	if (performance >= 45) return 'fine';
	if (performance >= STAFF_QUIT_PERFORMANCE) return 'unhappy';
	return 'about to walk';
}
