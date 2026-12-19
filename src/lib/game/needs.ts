/**
 * Needs: hunger and fatigue. Ported from Housemates' `systems/needs.ts`, for
 * the player instead of NPCs. Shared by client and server.
 *
 * Both read the same direction: **0 is fine, 100 is the limit, higher is more
 * pressing** (Housemates stores energy inverted as fatigue for this reason).
 * Every rate is per in-game minute, so anything that moves the clock moves
 * needs by the same minutes.
 *
 * - Hunger rises while awake, slower while asleep, and falls while eating.
 *   At `STARVING_AT` you can't work.
 * - Fatigue rises while awake (and eating) and falls while asleep. At
 *   `PASS_OUT_AT` you pass out and wake up at home once it's cleared.
 */
import { addMinutes } from './clock';
import { sleepPlaceId } from './homes';
import { needsRiseFactor } from './news';

export interface Needs {
	hunger: number;
	fatigue: number;
}

/** What you're doing while the minutes pass. */
export type Activity = 'awake' | 'asleep' | 'eating';

/** Where a new life starts: recently fed, recently slept. Housemates' starting values. */
export const STARTING_NEEDS: Needs = { hunger: 20, fatigue: 10 };

export const NEED_MAX = 100;

/** A need climbing from 0 to the max over `hours` game hours. */
const perHours = (hours: number) => NEED_MAX / (hours * 60);

/**
 * How fast each need builds, per game minute. Housemates' tuning: hunger full
 * in twelve hours gives two or three meals a day; fatigue full in sixteen
 * gives a sixteen-hour day.
 */
export const RISE = {
	hunger: perHours(12),
	fatigue: perHours(16)
} as const;

/**
 * Hunger builds at this share of its rate while asleep. At the full rate, a
 * night's sleep alone would take you two thirds of the way to starving.
 */
export const ASLEEP_HUNGER_FACTOR = 0.5;

/** How fast the matching activity clears a need, per game minute. */
export const RELIEF = {
	/** A meal (MEAL_MINUTES) takes you from starving to full. */
	hunger: NEED_MAX / 30,
	/** Eight hours of sleep take you from exhausted to rested. */
	fatigue: perHours(8)
} as const;

/** Hunger at which you're too hungry to work. */
export const STARVING_AT = NEED_MAX;

/** Fatigue at which you pass out. */
export const PASS_OUT_AT = NEED_MAX;

const clamp = (value: number) => Math.max(0, Math.min(NEED_MAX, value));

/** Needs after `minutes` of an activity. Returns a new object. */
export function advanceNeeds(
	needs: Needs,
	minutes: number,
	activity: Activity = 'awake',
	/** How well you sleep where you are (homes.ts' sleepQuality): scales fatigue relief. */
	sleepQuality = 1,
	/** How much faster fatigue builds awake today (a heatwave, news.ts), 1 = usual. */
	riseFactor = 1
): Needs {
	const hunger =
		activity === 'eating'
			? needs.hunger - RELIEF.hunger * minutes
			: needs.hunger + RISE.hunger * minutes * (activity === 'asleep' ? ASLEEP_HUNGER_FACTOR : 1);
	const fatigue =
		activity === 'asleep'
			? needs.fatigue - RELIEF.fatigue * sleepQuality * minutes
			: needs.fatigue + RISE.fatigue * riseFactor * minutes;
	return { hunger: clamp(hunger), fatigue: clamp(fatigue) };
}

/** Minutes of sleep it takes to clear `fatigue` completely. */
export function minutesToRest(fatigue: number): number {
	return Math.ceil(fatigue / RELIEF.fatigue);
}

/**
 * How bad a level is, calm to alarming. Each has its own colour
 * (`--need-<tone>` in app.css), so a need changes colour as it climbs.
 */
export type NeedTone = 'fine' | 'mild' | 'moderate' | 'pressing' | 'critical';

export interface NeedLevel {
	label: string;
	tone: NeedTone;
	/** The need is at a point where it stops you (can't work, passing out). */
	critical: boolean;
	/** Loud enough to deal with soon. */
	pressing: boolean;
}

/** Housemates' wording thresholds. */
export function hungerLevel(hunger: number): NeedLevel {
	if (hunger >= STARVING_AT) return { label: 'Starving', tone: 'critical', critical: true, pressing: true };
	if (hunger >= 85) return { label: 'Ravenous', tone: 'pressing', critical: false, pressing: true };
	if (hunger >= 60) return { label: 'Hungry', tone: 'moderate', critical: false, pressing: false };
	if (hunger >= 35) return { label: 'Peckish', tone: 'mild', critical: false, pressing: false };
	return { label: 'Fed', tone: 'fine', critical: false, pressing: false };
}

export function fatigueLevel(fatigue: number): NeedLevel {
	if (fatigue >= PASS_OUT_AT) return { label: 'Collapsing', tone: 'critical', critical: true, pressing: true };
	if (fatigue >= 90) return { label: 'Exhausted', tone: 'pressing', critical: false, pressing: true };
	if (fatigue >= 65) return { label: 'Tired', tone: 'moderate', critical: false, pressing: false };
	if (fatigue >= 40) return { label: 'Flagging', tone: 'mild', critical: false, pressing: false };
	return { label: 'Rested', tone: 'fine', critical: false, pressing: false };
}

interface Clock {
	day: number;
	hour: number;
	minute: number;
}

export interface TimeSpent {
	/** Columns to set: the clock and needs, plus home if you passed out. */
	set: { day: number; hour: number; minute: number; hunger: number; fatigue: number; locationId?: string };
	/** Minutes spent passed out, or null. */
	passedOut: number | null;
}

/**
 * `minutes` of `activity` from where the game is now: the new clock and needs.
 * Every action that moves the clock goes through this, so needs move with it.
 *
 * If you end up exhausted (`PASS_OUT_AT`) while awake, you pass out: you wake
 * up at home (the park bench without one) once fatigue has cleared. It's judged at the end of the action, so
 * a shift that exhausts you is still worked and paid. Callers then clear the
 * encounter instead of rolling one (`NO_ENCOUNTER`).
 */
/**
 * Time spent awake with no passing out: the clock and needs to set. For time
 * spent with someone (chat, texting, going somewhere or passing time together),
 * where `spendTime`'s pass-out would add the rest to the clock mid-conversation.
 * Fatigue stops at the limit; the next action outside does the passing out.
 */
export function spendTimeAwake(game: Needs & Clock & { id?: number }, minutes: number) {
	return { ...addMinutes(game.day, game.hour, game.minute, minutes), ...advanceNeeds(game, minutes, 'awake', 1, todaysRise(game)) };
}

/** Today's factor on fatigue (news.ts' heatwave) for a life, 1 without an id. */
function todaysRise(game: Clock & { id?: number }): number {
	return game.id === undefined ? 1 : needsRiseFactor(game.id, game.day);
}

export function spendTime(
	game: Needs & Clock & { homeId?: string | null; id?: number },
	minutes: number,
	activity: Activity = 'awake',
	sleepQuality = 1
): TimeSpent {
	const clock = addMinutes(game.day, game.hour, game.minute, minutes);
	const needs = advanceNeeds(game, minutes, activity, sleepQuality, todaysRise(game));
	if (activity === 'asleep' || needs.fatigue < PASS_OUT_AT) {
		return { set: { ...clock, ...needs }, passedOut: null };
	}

	const rest = minutesToRest(needs.fatigue);
	return {
		set: {
			...addMinutes(clock.day, clock.hour, clock.minute, rest),
			...advanceNeeds(needs, rest, 'asleep'),
			// Home, or the park bench if you have none
			locationId: sleepPlaceId(game.homeId)
		},
		passedOut: rest
	};
}
