/**
 * The game clock. Shared by client and server.
 *
 * Stored as `games.day` + `games.hour` (0-23) + `games.minute` (0-59). Rules
 * that care about the time of day (opening hours, shifts) look at the hour;
 * minutes come from things that take less than an hour, like conversation.
 * The weekday is derived from the day counter — day 1 is a Monday — so there is no column for it and no way for
 * the two to drift apart.
 */

export const HOURS_PER_DAY = 24;
export const MINUTES_PER_HOUR = 60;
export const MINUTES_PER_DAY = HOURS_PER_DAY * MINUTES_PER_HOUR;

/** Hour a new life starts at. */
export const DEFAULT_START_HOUR = 8;

/** Wake-up time the sleep modal suggests. The player can pick any hour. */
export const WAKE_HOUR = 8;

/** Hours that pass when the player chooses to wait. */
export const WAIT_HOURS = 1;

/**
 * Minutes that pass each time you say something in a conversation, picked at
 * random in this range (inclusive) so time doesn't tick in lockstep.
 */
export const CHAT_MINUTES = { min: 1, max: 2 } as const;

/** Minutes each text you send takes: cheaper than talking in person. */
export const TEXT_MINUTES = 1;

/**
 * A gap in a text thread long enough to mark with the time: the thread shows a
 * time line there, and the transcript the model reads gets one too, so a reply
 * the next morning knows it's the next morning.
 */
export const TEXT_GAP_MINUTES = 30;

/** Minutes from one in-game moment to another (negative if `b` is earlier). */
export function minutesBetween(
	a: { day: number; hour: number; minute: number },
	b: { day: number; hour: number; minute: number }
): number {
	return (b.day - a.day) * 24 * 60 + (b.hour - a.hour) * 60 + (b.minute - a.minute);
}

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

/**
 * Phases of the day (Tenants' four). Derived from the hour, never stored: the
 * hour stays the truth, and the phase is the coarse bucket that gives a time of
 * day its character — what a place is like, how a scene reads. Each phase runs
 * from its `start` hour to the next one's; night wraps past midnight to 06:00.
 */
export const PHASES = [
	{ id: 'morning', label: 'Morning', start: 6 },
	{ id: 'afternoon', label: 'Afternoon', start: 12 },
	{ id: 'evening', label: 'Evening', start: 18 },
	{ id: 'night', label: 'Night', start: 22 }
] as const;

export type Phase = (typeof PHASES)[number];
export type PhaseId = Phase['id'];

/** The phase an hour falls in. Hours before the first phase starts belong to the last (night). */
export function phaseAt(hour: number): Phase {
	let current: Phase = PHASES[PHASES.length - 1];
	for (const phase of PHASES) {
		if (hour >= phase.start) current = phase;
	}
	return current;
}

/** 24-hour clock face: 8 → "08:00". */
export function hourLabel(hour: number): string {
	return `${String(hour).padStart(2, '0')}:00`;
}

/** 24-hour clock face with minutes: (8, 5) → "08:05". */
export function timeLabel(hour: number, minute: number = 0): string {
	return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** "Monday · Day 1 · 08:05" — weekday reads naturally, the day number orders. */
export function clockLabel(day: number, hour: number, minute: number = 0): string {
	return `${weekdayLabel(day)} · Day ${day} · ${timeLabel(hour, minute)}`;
}

/** 560 → "9 hours 20 minutes", 60 → "1 hour", 45 → "45 minutes". */
export function durationLabel(minutes: number): string {
	const h = Math.floor(minutes / MINUTES_PER_HOUR);
	const m = minutes % MINUTES_PER_HOUR;
	const parts: string[] = [];
	if (h > 0) parts.push(`${h} ${h === 1 ? 'hour' : 'hours'}`);
	if (m > 0 || h === 0) parts.push(`${m} ${m === 1 ? 'minute' : 'minutes'}`);
	return parts.join(' ');
}

/**
 * Hours of sleep from `hour` until the next `wakeHour`. Always at least one:
 * waking at the current hour means this time tomorrow, not instantly.
 */
export function hoursUntilWake(hour: number, wakeHour: number = WAKE_HOUR): number {
	const diff = (wakeHour - hour + HOURS_PER_DAY) % HOURS_PER_DAY;
	return diff === 0 ? HOURS_PER_DAY : diff;
}

/**
 * Minutes of sleep from `hour:minute` until the next `wakeHour`:00. Always
 * positive, for the same reason as `hoursUntilWake`.
 */
export function minutesUntilWake(hour: number, minute: number, wakeHour: number = WAKE_HOUR): number {
	return hoursUntilWake(hour, wakeHour) * MINUTES_PER_HOUR - minute;
}

/**
 * Move the clock forward by minutes, rolling over the hour and midnight.
 */
export function addMinutes(
	day: number,
	hour: number,
	minute: number,
	minutes: number
): { day: number; hour: number; minute: number } {
	const total = hour * MINUTES_PER_HOUR + minute + minutes;
	const inDay = ((total % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
	return {
		day: day + Math.floor(total / MINUTES_PER_DAY),
		hour: Math.floor(inDay / MINUTES_PER_HOUR),
		minute: inDay % MINUTES_PER_HOUR
	};
}

/**
 * Move the clock forward whole hours, rolling over midnight into the next day.
 * Minutes don't change, so callers leave the minute as it is.
 */
export function addHours(day: number, hour: number, hours: number): { day: number; hour: number } {
	const total = hour + hours;
	return {
		day: day + Math.floor(total / HOURS_PER_DAY),
		hour: ((total % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY
	};
}
