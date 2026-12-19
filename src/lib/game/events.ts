/**
 * The city's weekly calendar: authored recurring events at its places (club
 * night, the farmers' market, open mic, quiz night, a street festival every
 * few weeks). Each is on at a place on certain weekdays and hours, draws a
 * crowd (more encounters there while it's on) and goes into the encounter
 * scenario. Some have something to do (`action`): perform at the open mic,
 * play the quiz, join the run club. Shared by client and server.
 *
 * Hours may run past midnight (`end` up to 48): an event on Friday 22-28
 * is still Friday's at 03:00 on Saturday.
 */
import { weekday, type WeekdayId } from './clock';
import { getLocation, isOpenAt } from './city';
import type { SkillId } from './skills';
import { weatherEncounterFactor, weatherLine } from './news';
import { seasonEncounterFactor } from './seasons';

export interface EventAction {
	/** Button and feed wording: "Perform a set". */
	label: string;
	/** What it takes, for the row: "An hour on stage". */
	blurb: string;
	minutes: number;
	/** The skill it trains (and that decides how it goes). */
	skill: SkillId;
	/** Experience for taking part. */
	xp: number;
	/** How it pays: tips by skill, a prize by chance, or nothing. */
	payout: 'tips' | 'prize' | 'none';
	/** Entry fee, if any. */
	cost?: number;
}

export interface CityEvent {
	id: string;
	name: string;
	locationId: string;
	weekdays: readonly WeekdayId[];
	/** Hour it starts (0-23) and ends (start < end, up to 48 for past midnight). */
	start: number;
	end: number;
	/** Only every `every` weeks, in week `offset` of each cycle (0-based, week 1 = day 1-7). */
	cycle?: { every: number; offset: number };
	/** For the scenario and the What's on list: what's going on right now. */
	scene: string;
	/** Encounter chance at the place while it's on, times the usual. */
	crowd: number;
	action?: EventAction;
}

export const CITY_EVENTS: readonly CityEvent[] = [
	{
		id: 'club-night',
		name: 'Club Night',
		locationId: 'club',
		weekdays: ['friday', 'saturday'],
		start: 22,
		end: 28,
		scene: 'It is club night with a guest DJ: the floor is packed and the queue goes round the block.',
		crowd: 1.8
	},
	{
		id: 'happy-hour',
		name: 'Happy Hour',
		locationId: 'bar',
		weekdays: ['monday', 'tuesday', 'thursday', 'friday'],
		start: 18,
		end: 20,
		scene: 'It is happy hour: two-for-one drinks and an after-work crowd at the counter.',
		crowd: 1.3
	},
	{
		id: 'quiz-night',
		name: 'Quiz Night',
		locationId: 'bar',
		weekdays: ['wednesday'],
		start: 19,
		end: 22,
		scene: 'It is quiz night: teams huddled round the tables over answer sheets, the quizmaster at the mic.',
		crowd: 1.5,
		action: {
			label: 'Play the quiz',
			blurb: 'A round of questions; the best team takes the pot',
			minutes: 60,
			skill: 'logic',
			xp: 30,
			payout: 'prize',
			cost: 5
		}
	},
	{
		id: 'open-mic',
		name: 'Open Mic',
		locationId: 'bar',
		weekdays: ['sunday'],
		start: 19,
		end: 23,
		scene: 'It is open mic night: a stool and a microphone in the corner, people taking turns to play, sing or read.',
		crowd: 1.5,
		action: {
			label: 'Perform a set',
			blurb: 'Take the stool for a few songs; a jar goes round for tips',
			minutes: 60,
			skill: 'creativity',
			xp: 35,
			payout: 'tips'
		}
	},
	{
		id: 'run-club',
		name: 'Run Club',
		locationId: 'park',
		weekdays: ['tuesday', 'thursday'],
		start: 7,
		end: 9,
		scene: 'The run club is meeting by the pond: a crowd in running gear stretching, then setting off round the paths.',
		crowd: 1.4,
		action: {
			label: 'Join the run',
			blurb: 'A group run round the park',
			minutes: 60,
			skill: 'fitness',
			xp: 30,
			payout: 'none'
		}
	},
	{
		id: 'farmers-market',
		name: "Farmers' Market",
		locationId: 'park',
		weekdays: ['saturday'],
		start: 8,
		end: 13,
		scene: "It is the Saturday farmers' market: stalls of bread, cheese and flowers along the paths, people browsing with coffee.",
		crowd: 1.5
	},
	{
		id: 'street-festival',
		name: 'Street Festival',
		locationId: 'park',
		weekdays: ['sunday'],
		start: 11,
		end: 22,
		cycle: { every: 4, offset: 3 },
		scene: 'The street festival is on: food stalls, a stage with live bands, bunting in the trees and crowds everywhere.',
		crowd: 2
	}
];

/** Tips at the open mic: a base, plus this per creativity level, times a random 0.5-1.5. */
export const TIPS_BASE = 8;
export const TIPS_PER_LEVEL = 9;
/** The quiz: chance to win, a base plus this per logic level, capped at certain. */
export const QUIZ_WIN_BASE = 0.1;
export const QUIZ_WIN_PER_LEVEL = 0.08;
export const QUIZ_PRIZE = 60;

export function getEvent(id: string): CityEvent | null {
	return CITY_EVENTS.find((e) => e.id === id) ?? null;
}

/** Week of the life, 0-based (week 0 = days 1-7). */
const weekIndex = (day: number) => Math.floor((day - 1) / 7);

function heldOnDay(event: CityEvent, day: number): boolean {
	if (day < 1) return false;
	if (!event.weekdays.includes(weekday(day).id)) return false;
	if (event.cycle && weekIndex(day) % event.cycle.every !== event.cycle.offset) return false;
	return true;
}

/**
 * The day this event's running occurrence belongs to, if it's on at
 * `day`/`hour` (yesterday's for the hours past midnight), else null.
 */
export function occurrenceDay(event: CityEvent, day: number, hour: number): number | null {
	if (heldOnDay(event, day) && hour >= event.start && hour < event.end) return day;
	if (event.end > 24 && heldOnDay(event, day - 1) && hour < event.end - 24) return day - 1;
	return null;
}

/** Events on at a place right now. */
export function eventsAt(locationId: string, day: number, hour: number): CityEvent[] {
	return CITY_EVENTS.filter((e) => e.locationId === locationId && occurrenceDay(e, day, hour) !== null);
}

/** Every event on anywhere right now. */
export function eventsOn(day: number, hour: number): CityEvent[] {
	return CITY_EVENTS.filter((e) => occurrenceDay(e, day, hour) !== null);
}

/** Key for "taken part in this occurrence already" (`games.eventDone`). */
export function occurrenceKey(event: CityEvent, day: number): string {
	return `${event.id}:${day}`;
}

/**
 * How much likelier an encounter is at a place right now: the busiest event
 * on there, times today's weather there (rain empties the park) and the
 * season (seasons.ts). 1 = usual.
 */
export function encounterChanceMultiplier(gameId: number, locationId: string, day: number, hour: number): number {
	const crowd = Math.max(1, ...eventsAt(locationId, day, hour).map((e) => e.crowd));
	const kind = getLocation(locationId).kind;
	// The season too (seasons.ts): the outdoors fills up in summer, empties in winter
	return crowd * weatherEncounterFactor(gameId, day, kind) * seasonEncounterFactor(day, kind);
}

/** The scenario line for what's on here now, or ''. */
export function eventLine(locationId: string, day: number, hour: number): string {
	return eventsAt(locationId, day, hour)
		.map((e) => e.scene)
		.join(' ');
}

export interface Upcoming {
	event: CityEvent;
	/** The day it's held (it starts that day at `start`). */
	day: number;
	/** On right now. */
	live: boolean;
}

/**
 * What's on from now through the next `days` days: running ones first, then
 * by start. For the city page's What's on list.
 */
export function upcomingEvents(day: number, hour: number, days: number): Upcoming[] {
	const out: Upcoming[] = [];
	for (const event of CITY_EVENTS) {
		const running = occurrenceDay(event, day, hour);
		if (running !== null) out.push({ event, day: running, live: true });
		for (let d = day; d < day + days; d++) {
			if (d === running) continue;
			if (!heldOnDay(event, d)) continue;
			// Today's that has already finished is gone
			if (d === day && hour >= event.end) continue;
			out.push({ event, day: d, live: false });
		}
	}
	return out.sort((a, b) => Number(b.live) - Number(a.live) || a.day - b.day || a.event.start - b.event.start);
}

/** Sanity: an event's hours must sit inside its place's opening hours. */
export function eventFitsPlace(event: CityEvent): boolean {
	const place = getLocation(event.locationId);
	for (let h = event.start; h < event.end; h++) if (!isOpenAt(place, h % 24)) return false;
	return true;
}

/** For scenarios: what's on here now plus today's weather if it matters, or ''. */
export function cityLifeLine(gameId: number, locationId: string, day: number, hour: number): string {
	return [eventLine(locationId, day, hour), weatherLine(gameId, day)].filter(Boolean).join(' ');
}
