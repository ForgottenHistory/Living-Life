/**
 * Holidays: one in each season, on the same day of it every year. Derived from
 * the day counter like the seasons (seasons.ts), never stored. Shared by
 * client and server.
 *
 * What a holiday does: its events (events.ts, `holiday`), the day's paper
 * (news.ts), a line in the encounter and text scenarios and for Lens posts
 * (`holidayLine`), and a text from whoever you're closest to (holidayService).
 * A new holiday is data here plus its events there.
 */
import { weekdayLabel } from './clock';
import { SEASONS, SEASON_DAYS, seasonOf, type SeasonId } from './seasons';

/** Days before a holiday that people start talking about it. */
export const HOLIDAY_TALK_DAYS = 3;

export interface Holiday {
	id: string;
	name: string;
	season: SeasonId;
	/** 1-based day of the season it falls on. */
	dayOfSeason: number;
	/** What it is, for the calendar. */
	blurb: string;
	/** On the day, for scenarios: what the city is like. */
	line: string;
	/** The day after, for scenarios. */
	after: string;
	/** The day's headline ({city} filled in by news.ts). */
	headline: string;
	/** Hour from which someone close to you texts about it. */
	textHour: number;
}

export const HOLIDAYS = [
	{
		id: 'valentines',
		name: "Valentine's Day",
		season: 'spring',
		dayOfSeason: 14,
		blurb: 'Flowers, chocolates and tables for two',
		line: 'Shop windows are full of hearts, people carry flowers home, and every table is set for two.',
		after: "Yesterday was Valentine's Day; wilting roses and half-price chocolates are everywhere.",
		headline: "{city} florists sell out by noon as Valentine's Day sweeps the city.",
		textHour: 10
	},
	{
		id: 'midsummer',
		name: 'Midsummer',
		season: 'summer',
		dayOfSeason: 13,
		blurb: 'The longest day: dancing in the park, then a bonfire',
		line: 'It is the longest day of the year: flower crowns, picnics and music, and a light that hardly fades.',
		after: 'Yesterday was Midsummer; the park is still strewn with flowers and half the city slept in.',
		headline: 'Longest day of the year: {city} heads for the park as the Midsummer bonfire goes up.',
		textHour: 11
	},
	{
		id: 'halloween',
		name: 'Halloween',
		season: 'autumn',
		dayOfSeason: 27,
		blurb: 'Costumes, pumpkins and a long night out',
		line: 'Pumpkins glow on the doorsteps, and people of all ages are out in costume.',
		after: 'Yesterday was Halloween; there are smashed pumpkins on the pavements and smudged face paint on the tram.',
		headline: 'Halloween in {city}: police ask residents to stop reporting "a suspicious skeleton".',
		textHour: 14
	},
	{
		id: 'new-year',
		name: "New Year's Eve",
		season: 'winter',
		dayOfSeason: SEASON_DAYS,
		blurb: 'The last night of the year, with fireworks at midnight',
		line: 'It is the last day of the year: everyone is talking about resolutions and where to be at midnight.',
		after: "It is New Year's Day: the first day of a new year, quiet streets, and spent fireworks in the gutters.",
		headline: 'Fireworks over City Park at midnight: {city} gets ready to see the year out.',
		textHour: 17
	}
] as const satisfies readonly Holiday[];

export type HolidayId = (typeof HOLIDAYS)[number]['id'];

/** The holiday on a day, or null. */
export function holidayOn(day: number): (Holiday & { id: HolidayId }) | null {
	if (day < 1) return null;
	const { season, dayOfSeason } = seasonOf(day);
	return HOLIDAYS.find((h) => h.season === season.id && h.dayOfSeason === dayOfSeason) ?? null;
}

export interface UpcomingHoliday {
	holiday: Holiday & { id: HolidayId };
	day: number;
	/** Days from now: 0 = today. */
	inDays: number;
}

/** Each holiday's next time from `day` on (today's included), soonest first: a year's worth. */
export function upcomingHolidays(day: number): UpcomingHoliday[] {
	const out: UpcomingHoliday[] = [];
	for (let d = day; d < day + SEASONS.length * SEASON_DAYS; d++) {
		const holiday = holidayOn(d);
		if (holiday) out.push({ holiday, day: d, inDays: d - day });
	}
	return out;
}

/** The scenario's line for a holiday that's today, was yesterday, or is a few days off; else ''. */
export function holidayLine(day: number): string {
	const today = holidayOn(day);
	if (today) return `Today is ${today.name}. ${today.line}`;
	const lines: string[] = [];
	const yesterday = holidayOn(day - 1);
	if (yesterday) lines.push(yesterday.after);
	const [next] = upcomingHolidays(day);
	if (next.inDays === 1) lines.push(`Tomorrow is ${next.holiday.name}.`);
	else if (next.inDays <= HOLIDAY_TALK_DAYS) lines.push(`${next.holiday.name} is on ${weekdayLabel(next.day)}, in ${next.inDays} days.`);
	return lines.join(' ');
}
