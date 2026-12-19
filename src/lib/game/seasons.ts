/**
 * Seasons: the year runs spring → summer → autumn → winter, `SEASON_DAYS` each,
 * starting with spring on day 1. Derived from the day counter like the weekday,
 * never stored. Shared by client and server.
 *
 * Effects are light: the outdoors is busier in summer and quieter in winter
 * (`seasonEncounterFactor`, folded into events.ts' `encounterChanceMultiplier`),
 * and a line in the encounter and text scenarios (`seasonLine`).
 */

/** Days in each season. */
export const SEASON_DAYS = 28;

export const SEASONS = [
	{
		id: 'spring',
		label: 'Spring',
		line: 'The trees are coming into leaf and the evenings are getting lighter.',
		effect: null
	},
	{
		id: 'summer',
		label: 'Summer',
		line: 'Long warm days; people stay out late and the park is full.',
		effect: 'The park and the outdoors are busier'
	},
	{
		id: 'autumn',
		label: 'Autumn',
		line: 'Leaves on the pavements, a chill in the mornings, dark by early evening.',
		effect: null
	},
	{
		id: 'winter',
		label: 'Winter',
		line: 'Cold, short days; people hurry between warm places and the park is nearly empty.',
		effect: 'Fewer people out of doors'
	}
] as const;

export type Season = (typeof SEASONS)[number];
export type SeasonId = Season['id'];

/** Encounter factor by season, for kinds of place out of doors. */
export const SEASON_OUTDOOR_ENCOUNTER_FACTOR: Record<SeasonId, number> = {
	spring: 1,
	summer: 1.4,
	autumn: 1,
	winter: 0.7
};

/** Location kinds the season changes (city.ts' LOCATION_KINDS). */
export const SEASON_KINDS: readonly string[] = ['outdoors'];

export interface SeasonInfo {
	season: Season;
	/** 1-based day within the season. */
	dayOfSeason: number;
	/** 1-based year of the life. */
	year: number;
	/** Early, mid or late in the season. */
	part: 'early' | 'mid' | 'late';
}

export function seasonOf(day: number): SeasonInfo {
	const index = Math.floor((Math.max(1, day) - 1) / SEASON_DAYS);
	const season = SEASONS[index % SEASONS.length];
	const dayOfSeason = ((Math.max(1, day) - 1) % SEASON_DAYS) + 1;
	const third = SEASON_DAYS / 3;
	return {
		season,
		dayOfSeason,
		year: Math.floor(index / SEASONS.length) + 1,
		part: dayOfSeason <= third ? 'early' : dayOfSeason <= 2 * third ? 'mid' : 'late'
	};
}

/** "Early summer", "Late winter". */
export function seasonLabel(day: number): string {
	const { season, part } = seasonOf(day);
	return `${part[0].toUpperCase()}${part.slice(1)} ${season.label.toLowerCase()}`;
}

/** The scenario's line for the season. */
export function seasonLine(day: number): string {
	const { season } = seasonOf(day);
	return `It is ${seasonLabel(day).toLowerCase()}. ${season.line}`;
}

/** Days until the next season starts (1 on a season's last day). */
export function daysUntilNextSeason(day: number): number {
	return SEASON_DAYS - seasonOf(day).dayOfSeason + 1;
}

/** Factor on the encounter chance at a kind of place in this season. */
export function seasonEncounterFactor(day: number, kind: string): number {
	return SEASON_KINDS.includes(kind) ? SEASON_OUTDOOR_ENCOUNTER_FACTOR[seasonOf(day).season.id] : 1;
}
