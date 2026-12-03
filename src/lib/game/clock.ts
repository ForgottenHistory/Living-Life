/**
 * The game clock. Shared by client and server.
 *
 * Stored as `games.day` + `games.hour` (0-23). The weekday is derived from the
 * day counter — day 1 is a Monday — so there is no column for it and no way for
 * the two to drift apart.
 */

export const HOURS_PER_DAY = 24;

/** Hour a new life starts at. */
export const DEFAULT_START_HOUR = 8;

/** Wake-up time the sleep modal suggests. The player can pick any hour. */
export const WAKE_HOUR = 8;

/** Hours that pass when the player chooses to wait. */
export const WAIT_HOURS = 1;

/** Money a new life starts with, unless the setup form says otherwise. */
export const DEFAULT_STARTING_MONEY = 1000;

export const WEEKDAYS = [
	{ id: 'monday', label: 'Monday', short: 'Mon' },
	{ id: 'tuesday', label: 'Tuesday', short: 'Tue' },
	{ id: 'wednesday', label: 'Wednesday', short: 'Wed' },
	{ id: 'thursday', label: 'Thursday', short: 'Thu' },
	{ id: 'friday', label: 'Friday', short: 'Fri' },
	{ id: 'saturday', label: 'Saturday', short: 'Sat' },
	{ id: 'sunday', label: 'Sunday', short: 'Sun' }
] as const;

export type WeekdayId = (typeof WEEKDAYS)[number]['id'];

export const DAYS_PER_WEEK = WEEKDAYS.length;

/** Which weekday a given day number falls on. Day 1 is Monday. */
export function weekday(day: number): (typeof WEEKDAYS)[number] {
	// Guard against day 0 or negatives so a malformed value can't wrap oddly.
	const index = ((Math.max(1, day) - 1) % DAYS_PER_WEEK + DAYS_PER_WEEK) % DAYS_PER_WEEK;
	return WEEKDAYS[index];
}

export function weekdayLabel(day: number): string {
	return weekday(day).label;
}

export function isWeekend(day: number): boolean {
	const id = weekday(day).id;
	return id === 'saturday' || id === 'sunday';
}

/** 24-hour clock face: 8 → "08:00". */
export function hourLabel(hour: number): string {
	return `${String(hour).padStart(2, '0')}:00`;
}

/** "Monday · Day 1 · 08:00" — weekday reads naturally, the day number orders. */
export function clockLabel(day: number, hour: number): string {
	return `${weekdayLabel(day)} · Day ${day} · ${hourLabel(hour)}`;
}

/**
 * Hours of sleep from `hour` until the next `wakeHour`. Always at least one:
 * waking at the current hour means this time tomorrow, not instantly.
 */
export function hoursUntilWake(hour: number, wakeHour: number = WAKE_HOUR): number {
	const diff = (wakeHour - hour + HOURS_PER_DAY) % HOURS_PER_DAY;
	return diff === 0 ? HOURS_PER_DAY : diff;
}

/** Move the clock forward, rolling over midnight into the next day. */
export function addHours(day: number, hour: number, hours: number): { day: number; hour: number } {
	const total = hour + hours;
	return {
		day: day + Math.floor(total / HOURS_PER_DAY),
		hour: ((total % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY
	};
}
