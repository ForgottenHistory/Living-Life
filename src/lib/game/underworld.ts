/**
 * The darker side: the fixer's shady jobs, police heat and a criminal record,
 * the casino heist, reputation (standing and notoriety) and your rival.
 * Tunables and pure helpers, shared by client and server; the actions live in
 * `underworldService.ts`.
 */
import { isOpenAt, getLocation } from './city';
import { getHome } from './homes';
import { skillLevel } from './skills';

// ── The fixer ──

/** Where the fixer drinks: The Low Light and The Brass Monkey. */
export const FIXER_LOCATION_IDS: readonly string[] = ['bar', 'club'];
/** The fixer is in from this hour… */
export const FIXER_FROM_HOUR = 22;
/** …until this one (past midnight), and only while the place is open. */
export const FIXER_UNTIL_HOUR = 4;

/** Whether the fixer is at `locationId` at `hour`. */
export function fixerHere(locationId: string, hour: number): boolean {
	if (!FIXER_LOCATION_IDS.includes(locationId)) return false;
	if (!isOpenAt(getLocation(locationId), hour)) return false;
	return hour >= FIXER_FROM_HOUR || hour < FIXER_UNTIL_HOUR;
}

/** "22:00–04:00", for the panel. */
export const FIXER_HOURS_LABEL = `${String(FIXER_FROM_HOUR).padStart(2, '0')}:00–${String(FIXER_UNTIL_HOUR).padStart(2, '0')}:00`;

export interface ShadyJob {
	id: string;
	title: string;
	/** What the fixer says it is. */
	pitch: string;
	/** Shady jobs done before the fixer trusts you with this one. */
	afterJobs: number;
	pay: number;
	/** Minutes it takes on top of any travel (`roundTrip`). */
	minutes: number;
	/** Whether it's a trip across town and back (twice your travel time on top). */
	roundTrip: boolean;
	/** Chance of getting caught before heat and skills. */
	risk: number;
	/** Skills that lower the risk, each level by RISK_PER_SKILL_LEVEL. */
	skills: readonly ('fitness' | 'charisma' | 'logic')[];
	/** Heat it adds, caught or not. */
	heat: number;
	/** The fine if you're caught. */
	fine: number;
}

/** The fixer's work, easiest first. */
export const SHADY_JOBS: readonly ShadyJob[] = [
	{
		id: 'package',
		title: 'Deliver a package',
		pitch: 'A taped-up shoebox to a door across town. Don\'t open it, don\'t be late.',
		afterJobs: 0,
		pay: 220,
		minutes: 20,
		roundTrip: true,
		risk: 0.1,
		skills: ['fitness'],
		heat: 8,
		fine: 300
	},
	{
		id: 'collect',
		title: 'Collect a debt',
		pitch: 'A bookie\'s client is three weeks behind. Go and remind him, politely.',
		afterJobs: 2,
		pay: 550,
		minutes: 90,
		roundTrip: false,
		risk: 0.16,
		skills: ['charisma', 'fitness'],
		heat: 12,
		fine: 600
	},
	{
		id: 'van',
		title: 'Drive a van',
		pitch: 'A van from the docks to a lock-up, no questions, back before sunrise.',
		afterJobs: 4,
		pay: 1200,
		minutes: 150,
		roundTrip: false,
		risk: 0.22,
		skills: ['logic', 'fitness'],
		heat: 18,
		fine: 1200
	}
];

export function getShadyJob(id: string): ShadyJob | null {
	return SHADY_JOBS.find((j) => j.id === id) ?? null;
}

/** Each skill level lowers a job's risk by this much. */
export const RISK_PER_SKILL_LEVEL = 0.01;
/** Each point of heat adds this much to the risk. */
export const RISK_PER_HEAT = 0.004;
/** The risk never goes below or above these. */
export const MIN_RISK = 0.03;
export const MAX_RISK = 0.85;
/** Above this heat the fixer won't give you work: lie low first. */
export const HEAT_TOO_HOT = 80;

/** The chance of getting caught on `job`, with your skills and heat. */
export function catchChance(job: Pick<ShadyJob, 'risk' | 'skills'>, game: { skills: string; heat: number }): number {
	const skillCut = job.skills.reduce((sum, s) => sum + skillLevel(game.skills, s) * RISK_PER_SKILL_LEVEL, 0);
	return clamp(job.risk + game.heat * RISK_PER_HEAT - skillCut, MIN_RISK, MAX_RISK);
}

/** How long `job` takes, with your travel time for a round trip. */
export function jobMinutes(job: ShadyJob, travelMinutes: number): number {
	return job.minutes + (job.roundTrip ? 2 * travelMinutes : 0);
}

// ── The back-room card game ──

/** Stakes you can sit down with at the back-room table. */
export const CARD_STAKES: readonly number[] = [20, 50, 100, 250, 500];
/** A hand takes this long. */
export const CARD_MINUTES = 45;
/** Your chance of taking the pot before skills… */
export const CARD_BASE_WIN = 0.42;
/** …plus this per level of charisma (reading people) and logic (counting). */
export const CARD_WIN_PER_LEVEL = 0.015;
export const CARD_MAX_WIN = 0.75;
/** A police raid on the back room, before heat. */
export const CARD_RAID_CHANCE = 0.03;
export const CARD_HEAT = 2;
export const CARD_FINE = 150;

export function cardWinChance(skills: string): number {
	const levels = skillLevel(skills, 'charisma') + skillLevel(skills, 'logic');
	return Math.min(CARD_MAX_WIN, CARD_BASE_WIN + CARD_WIN_PER_LEVEL * levels);
}

export function cardRaidChance(heat: number): number {
	return clamp(CARD_RAID_CHANCE + heat * RISK_PER_HEAT * 0.5, 0, MAX_RISK);
}

// ── Getting caught ──

/** Where you're let out. */
export const STATION_LOCATION_ID = 'station';
/** A first offence you can pay for: booked, fined and out after this long. */
export const BOOKING_MINUTES = 180;
/** Otherwise a night in the cell, let out at this hour… */
export const CELL_RELEASE_HOUR = 8;
/** …and never less than this long. */
export const CELL_MIN_MINUTES = 240;
/** How well you sleep on a cell bench. */
export const CELL_SLEEP_QUALITY = 0.4;
/** Heat added by an arrest, on top of the job's. */
export const ARREST_HEAT = 20;
/** Standing lost per arrest (stored bump). */
export const ARREST_STANDING = -4;

// ── Heat ──

export const HEAT_MAX = 100;
/** Heat lost each day. */
export const HEAT_DECAY_PER_DAY = 10;
/** From here the police take an interest: stops, questions, a profile line. */
export const HEAT_WATCHED = 50;
/** Each day you're watched, the chance they stop you for questioning. */
export const POLICE_STOP_CHANCE = 0.3;
export const POLICE_STOP_STANDING = -2;

export function addHeat(heat: number, amount: number): number {
	return clamp(Math.round((heat + amount) * 10) / 10, 0, HEAT_MAX);
}

/** Heat as a need-style level, for the bar. */
export function heatLevel(heat: number): { label: string; tone: 'fine' | 'mild' | 'moderate' | 'pressing' | 'critical' } {
	if (heat >= HEAT_TOO_HOT) return { label: 'Red hot', tone: 'critical' };
	if (heat >= HEAT_WATCHED) return { label: 'Watched', tone: 'pressing' };
	if (heat >= 25) return { label: 'Warm', tone: 'moderate' };
	if (heat > 0) return { label: 'Low', tone: 'mild' };
	return { label: 'Cold', tone: 'fine' };
}

// ── The heist ──

/** Shady jobs done before the fixer pitches the heist. */
export const HEIST_PITCH_AFTER = 5;
export const HEIST_LOCATION_ID = 'casino';
/** Casing the place: at the casino, at night, this long. */
export const CASE_MINUTES = 120;
/** Each casing's bonus is half the one before: CASE_BONUS × (1 − ½ⁿ). */
export const CASE_BONUS = 0.2;
/** Casing counts as night from this hour into the morning (FIXER_UNTIL_HOUR). */
export const CASE_FROM_HOUR = 22;

export const HEIST_GEAR = [
	{ tier: 1, label: 'Basic kit', blurb: 'Gloves, bolt cutters, a cloned keycard that works most of the time.', price: 600, bonus: 0.08 },
	{ tier: 2, label: 'Professional kit', blurb: 'Signal jammer, a drill that whispers, earpieces for the crew.', price: 2500, bonus: 0.18 }
] as const;

export function gearFor(tier: number) {
	return HEIST_GEAR.find((g) => g.tier === tier) ?? null;
}

/** Contacts need at least this many relationship points to join (Friend). */
export const CREW_MIN_RELATIONSHIP = 25;
/** How many can come along. */
export const HEIST_MAX_CREW = 3;
/** Each crew member adds this, plus CREW_CLOSE_BONUS more if closer than Friend. */
export const CREW_BONUS = 0.07;
export const CREW_CLOSE_BONUS = 0.03;
export const CREW_CLOSE_AT = 70;
/** The night runs from this hour on the planned day… */
export const HEIST_START_HOUR = 23;
/** …to this hour the next morning. */
export const HEIST_END_HOUR = 4;
export const HEIST_MINUTES = 90;
/** Success before anything else. */
export const HEIST_BASE_CHANCE = 0.12;
/** Per level of logic and fitness. */
export const HEIST_PER_SKILL_LEVEL = 0.015;
export const HEIST_MIN_CHANCE = 0.05;
export const HEIST_MAX_CHANCE = 0.9;
/** The vault's take, somewhere between these. */
export const HEIST_TAKE = { min: 40000, max: 90000 } as const;
/** Each crew member's cut of the take. */
export const HEIST_CREW_SHARE = 0.15;
export const HEIST_HEAT = 45;
export const HEIST_NOTORIETY = 30;
/** Busted: days inside (then let out at CELL_RELEASE_HOUR). */
export const HEIST_JAIL_DAYS = 5;
/** Busted: needs when you're let out (you were fed and slept, badly). */
export const JAIL_RELEASE_NEEDS = { hunger: 40, fatigue: 25 } as const;
export const HEIST_BUST_NOTORIETY = 15;
export const HEIST_BUST_STANDING = -15;
export const HEIST_BUST_RECORD = 3;
/** Relationship points with each crew member, by outcome. */
export const CREW_WIN_POINTS = 20;
export const CREW_BUST_POINTS = -60;
export const CREW_NO_SHOW_POINTS = -8;

/** Whether `day:hour` falls in the heist night of `nightDay`. */
export function inHeistWindow(nightDay: number, day: number, hour: number): boolean {
	return (day === nightDay && hour >= HEIST_START_HOUR) || (day === nightDay + 1 && hour < HEIST_END_HOUR);
}

/** Whether the heist night of `nightDay` is over at `day:hour`. */
export function heistWindowOver(nightDay: number, day: number, hour: number): boolean {
	return day > nightDay + 1 || (day === nightDay + 1 && hour >= HEIST_END_HOUR);
}

/** Whether you can case the casino at `hour` (at night, while it's open). */
export function canCaseAt(hour: number): boolean {
	return (hour >= CASE_FROM_HOUR || hour < FIXER_UNTIL_HOUR) && isOpenAt(getLocation(HEIST_LOCATION_ID), hour);
}

export function caseBonus(casedTimes: number): number {
	return CASE_BONUS * (1 - Math.pow(0.5, casedTimes));
}

/** The heist's chance of success, with everything that goes into it. */
export function heistChance(
	heist: { casedTimes: number; gear: number },
	crewRelationships: readonly number[],
	game: { skills: string; heat: number }
): number {
	const crew = crewRelationships.reduce((sum, r) => sum + CREW_BONUS + (r >= CREW_CLOSE_AT ? CREW_CLOSE_BONUS : 0), 0);
	const skills = (skillLevel(game.skills, 'logic') + skillLevel(game.skills, 'fitness')) * HEIST_PER_SKILL_LEVEL;
	return clamp(
		HEIST_BASE_CHANCE + caseBonus(heist.casedTimes) + (gearFor(heist.gear)?.bonus ?? 0) + crew + skills - game.heat * RISK_PER_HEAT,
		HEIST_MIN_CHANCE,
		HEIST_MAX_CHANCE
	);
}

// ── Reputation ──

/**
 * Two axes. **Standing**: what respectable people think of you. **Notoriety**:
 * what the other kind know about you. Each is what's stored on the game
 * (`games.standing`, `games.notoriety`: bumps from things that happened) plus
 * what shows by itself: your home, your rank, your record, the casino.
 */
export const STANDING_PER_HOME_TIER = 6;
export const STANDING_PER_RANK = 5;
export const STANDING_HOMELESS = -10;
/** The casino tally (games.casinoNet) past which it's talked about. */
export const CASINO_TALK = 2000;
export const CASINO_LOSS_STANDING = -5;
export const CASINO_WIN_NOTORIETY = 5;
export const NOTORIETY_PER_ARREST = 5;
/** Standing for a set at the open mic (city life's event, a stored bump). */
export const PERFORM_STANDING = 1;
/** Standing lost on being evicted (a stored bump, from the rent catch-up). */
export const EVICTION_STANDING = -10;

export const STANDING_TIERS = [
	{ id: 'scorned', label: 'Looked down on', min: -Infinity },
	{ id: 'nobody', label: 'Nobody', min: 0 },
	{ id: 'known', label: 'Known', min: 10 },
	{ id: 'respected', label: 'Respected', min: 30 },
	{ id: 'admired', label: 'Admired', min: 60 },
	{ id: 'pillar', label: 'Pillar of the city', min: 100 }
] as const;

export const NOTORIETY_TIERS = [
	{ id: 'clean', label: 'Clean', min: -Infinity },
	{ id: 'dodgy', label: 'Dodgy', min: 10 },
	{ id: 'connected', label: 'Connected', min: 30 },
	{ id: 'notorious', label: 'Notorious', min: 60 },
	{ id: 'legend', label: 'Underworld legend', min: 100 }
] as const;

export type ReputationAxis = 'standing' | 'notoriety';
export type Tier = { id: string; label: string; min: number };

export interface ReputationGame {
	standing: number;
	notoriety: number;
	homeId: string | null;
	jobRank: number;
	jobId: string | null;
	criminalRecord: number;
	casinoNet: number;
}

export function standingOf(game: ReputationGame): number {
	const home = getHome(game.homeId);
	let total = game.standing;
	total += home ? (home.tier - 1) * STANDING_PER_HOME_TIER : STANDING_HOMELESS;
	if (game.jobId) total += game.jobRank * STANDING_PER_RANK;
	if (game.casinoNet <= -CASINO_TALK) total += CASINO_LOSS_STANDING;
	return Math.round(total * 10) / 10;
}

export function notorietyOf(game: ReputationGame): number {
	let total = game.notoriety + game.criminalRecord * NOTORIETY_PER_ARREST;
	if (game.casinoNet >= CASINO_TALK) total += CASINO_WIN_NOTORIETY;
	return Math.max(0, Math.round(total * 10) / 10);
}

export function tierOf(tiers: readonly Tier[], value: number): Tier {
	let tier = tiers[0];
	for (const t of tiers) if (value >= t.min) tier = t;
	return tier;
}

export function standingTier(game: ReputationGame): Tier {
	return tierOf(STANDING_TIERS, standingOf(game));
}

export function notorietyTier(game: ReputationGame): Tier {
	return tierOf(NOTORIETY_TIERS, notorietyOf(game));
}

/** The next tier up and how far there is to go, or null at the top. */
export function nextTier(tiers: readonly Tier[], value: number): Tier | null {
	return tiers.find((t) => t.min > value) ?? null;
}

// ── The rival ──

/** A rival turns up from this day on (someone has to have noticed you). */
export const RIVAL_AFTER_DAY = 3;
/** Each day, the chance they one-up you (a feed line). */
export const RIVAL_JAB_CHANCE = 0.3;
/** A work rival's jab costs you this much performance. */
export const RIVAL_JAB_PERFORMANCE = 2;
/** The chance they turn up where you are, on an encounter roll. */
export const RIVAL_SHOW_CHANCE = 0.08;
/** A town rival is beaten once your standing reaches this tier, or notoriety this one. */
export const RIVAL_BEATEN_STANDING = 'respected';
export const RIVAL_BEATEN_NOTORIETY = 'notorious';

/** What they did to one-up you, by kind. `{name}` and `{place}` are filled in. */
export const RIVAL_JABS: Record<'promotion' | 'standing', readonly string[]> = {
	promotion: [
		'{name} took credit for your idea in front of the manager at {place}.',
		'{name} stayed late at {place} and made sure the boss saw it.',
		'{name} swapped onto the good shifts at {place} before you could ask.',
		'{name} got a "great job" from the boss at {place}, loudly, near you.'
	],
	standing: [
		'{name} has been telling people you owe money all over town.',
		'{name} showed up somewhere you were and made a point of being better dressed.',
		'Someone repeated a joke about you; it started with {name}.',
		'{name} got a round of applause somewhere and looked straight at you.'
	]
};

function clamp(n: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, n));
}
