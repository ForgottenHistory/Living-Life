/**
 * People from your routine: coworkers, each place's regular, how close you
 * are to the people in your phone, and the favours they ask. Tunables and
 * pure helpers, shared by client and server (`peopleService` does the rest).
 */

import { LOCATIONS, isOpenAt, openThrough, type Location } from './city';
import { MINUTES_PER_DAY, MINUTES_PER_HOUR, hourLabel, weekdayLabel } from './clock';
import { formatMoney } from './money';

// ── Encounters ──

/** Library characters put on your shift when you take a job: from 1 up to this many. */
export const MAX_COWORKERS = 2;

/** Chance that finishing a shift finds one of your coworkers still around. */
export const COWORKER_CHANCE = 0.5;

/** Chance a place's regular turns up when you're there in their usual hours. */
export const REGULAR_CHANCE = 0.35;

/** How long a regular's usual stay is, in hours (shorter if the place isn't open that long). */
export const REGULAR_HOURS = 4;

/** Visits (arriving, waiting or eating there) after which you're a regular too. */
export const REGULAR_AFTER_VISITS = 5;

/** Minutes since day 1 00:00: one number for comparing moments. */
export function absoluteMinutes(at: { day: number; hour: number; minute: number }): number {
	return (at.day - 1) * MINUTES_PER_DAY + at.hour * MINUTES_PER_HOUR + at.minute;
}

/** Whether `hour` falls in a regular's usual stay (from `fromHour` for `hours`). */
export function inRegularHours(regular: { fromHour: number; hours: number }, hour: number): boolean {
	return (hour - regular.fromHour + 24) % 24 < regular.hours;
}

/** "18:00–22:00" */
export function regularHoursLabel(regular: { fromHour: number; hours: number }): string {
	return `${hourLabel(regular.fromHour)}–${hourLabel((regular.fromHour + regular.hours) % 24)}`;
}

/**
 * A usual stay at a place: a random start whose REGULAR_HOURS are all open
 * hours, or the whole of a shorter opening.
 */
export function pickRegularHours(place: Location): { fromHour: number; hours: number } {
	const open = Array.from({ length: 24 }, (_, h) => h).filter((h) => isOpenAt(place, h));
	if (open.length === 0) return { fromHour: 0, hours: 24 };
	const span = Math.min(REGULAR_HOURS, open.length);
	const starts = open.filter((h) => Array.from({ length: span }, (_, i) => (h + i) % 24).every((x) => isOpenAt(place, x)));
	const pool = starts.length > 0 ? starts : open;
	return { fromHour: pool[Math.floor(Math.random() * pool.length)], hours: span };
}

// ── Relationships ──

/** Points for each line in an encounter chat (yours or theirs), before the day's taper (taperedChatPoints). */
export const POINTS_PER_ENCOUNTER_MESSAGE = 1;
/** Points for each text (yours or theirs; one row per line), before the day's taper. */
export const POINTS_PER_TEXT = 0.5;

/**
 * What a day's chat with someone is worth: the square root of its points, so
 * talking on many days brings you closer than one very long chat.
 */
export function taperedChatPoints(dayPoints: number): number {
	return Math.sqrt(dayPoints);
}

/** Turning up to a meetup you planned. */
export const POINTS_MEETUP_KEPT = 8;
/** Not turning up (missedMeetups). */
export const POINTS_STOOD_UP = -12;
/** Doing a favour (on top of the meetup for coming to their thing). */
export const POINTS_FAVOUR_DONE = 25;
/** Saying no to a favour. */
export const POINTS_FAVOUR_DECLINED = -3;
/** Leaving a favour unanswered until it's too late. */
export const POINTS_FAVOUR_IGNORED = -5;
/** Agreeing to a favour, then not showing up. */
export const POINTS_FAVOUR_MISSED = -12;

/** Named levels, lowest first: `min` points to reach it. */
export const RELATIONSHIP_LEVELS = [
	{ id: 'strained', label: 'Strained', min: -Infinity },
	{ id: 'acquaintance', label: 'Acquaintance', min: 0 },
	{ id: 'friend', label: 'Friend', min: 25 },
	{ id: 'close', label: 'Close Friend', min: 70 },
	{ id: 'best', label: 'Best Friend', min: 150 }
] as const;

export type RelationshipLevel = (typeof RELATIONSHIP_LEVELS)[number];

export function relationshipLevel(points: number): RelationshipLevel {
	let level: RelationshipLevel = RELATIONSHIP_LEVELS[0];
	for (const l of RELATIONSHIP_LEVELS) if (points >= l.min) level = l;
	return level;
}

/** The scenario's line for how they see you. */
export function relationshipLine(points: number, charName: string, userName: string): string {
	switch (relationshipLevel(points).id) {
		case 'strained':
			return `Things are strained between them: ${userName} has let ${charName} down lately, and ${charName} hasn't forgotten.`;
		case 'acquaintance':
			return `${charName} knows ${userName} only a little so far.`;
		case 'friend':
			return `${charName} considers ${userName} a friend.`;
		case 'close':
			return `${charName} considers ${userName} a close friend.`;
		case 'best':
			return `${charName} considers ${userName} their best friend.`;
	}
}

// ── Favours ──

/** Chance per in-game hour that someone in your phone asks you a favour, while none is open: about one every nine days. */
export const FAVOUR_CHANCE_PER_HOUR = 0.006;
/** How many days ahead a favour with a time (moving, their thing) is set: 1 to this. */
export const FAVOUR_LEAD_DAYS = 3;
/** Hours helping someone move takes. */
export const MOVE_HOURS = 3;
/** The earliest and latest hour a move may start at. */
export const MOVE_EARLIEST_HOUR = 8;
export const MOVE_LATEST_HOUR = 16;
/** After the time they asked for, how long they're still there for you to help. */
export const MOVE_WINDOW_HOURS = 1;
/** Hours you have to answer a loan request. */
export const LOAN_ANSWER_HOURS = 24;
/** Amounts they ask to borrow. */
export const LOAN_AMOUNTS = [20, 40, 60, 100, 150] as const;
/** Days until they pay a loan back. */
export const LOAN_REPAY_DAYS = 4;
/** Chance they actually pay it back. */
export const LOAN_REPAY_CHANCE = 0.9;
/** Hours their thing (an event favour) may start at. */
export const EVENT_HOURS = [18, 19, 20, 21] as const;
/** Kinds of place for their thing. */
export const EVENT_PLACE_KINDS: readonly string[] = ['food', 'nightlife', 'outdoors'];

export type FavourKind = 'move' | 'event' | 'loan';
export const FAVOUR_KINDS: readonly FavourKind[] = ['move', 'event', 'loan'];

export interface FavourLike {
	kind: FavourKind;
	locationId: string | null;
	day: number | null;
	hour: number | null;
	amount: number | null;
}

function when(f: FavourLike, getName: (id: string) => string): string {
	return `${getName(f.locationId ?? '')}, ${weekdayLabel(f.day ?? 1)} (day ${f.day}) at ${hourLabel(f.hour ?? 0)}`;
}

/** What they're asking, for the panel, the notice and the scenario: "lend them $40, to pay back in 4 days". */
export function favourAsk(f: FavourLike, getName: (id: string) => string): string {
	switch (f.kind) {
		case 'move':
			return `help them move house: meet at ${when(f, getName)} for ${MOVE_HOURS} hours of carrying boxes`;
		case 'event':
			return `come to their thing at ${when(f, getName)}`;
		case 'loan':
			return `lend them ${formatMoney(f.amount ?? 0)}, to pay back in ${LOAN_REPAY_DAYS} days`;
	}
}

/** Public places that suit a favour of this kind (event: food, nightlife, outdoors). */
export function favourPlaces(kind: FavourKind): Location[] {
	return LOCATIONS.filter((l) => l.isPublic && (kind !== 'event' || EVENT_PLACE_KINDS.includes(l.kind)));
}

/** Whether `place` is open for the whole move from `hour`. */
export function moveFits(place: Location, hour: number): boolean {
	return openThrough(place, hour, 0, MOVE_HOURS * MINUTES_PER_HOUR);
}
