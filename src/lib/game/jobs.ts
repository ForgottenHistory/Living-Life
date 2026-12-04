/**
 * Jobs. Prebuilt like the city: each belongs to a location, and you find it by
 * going there and asking. Shared by client and server.
 *
 * `games.jobId` stores one of these ids (null = unemployed). As with locations,
 * renaming is free but changing or removing an id strands saves holding it —
 * `getJob()` returns null for an unknown id, which reads as unemployed.
 *
 * Shifts stay within one day (`end` <= 24) so "which day's shift is this" never
 * needs answering. Each shift must also sit inside its location's opening hours.
 */
import { WEEKDAYS, weekday, type WeekdayId } from './clock';

export interface Job {
	id: string;
	/** Where the job is — a location id from city.ts. */
	locationId: string;
	title: string;
	description: string;
	hourlyPay: number;
	workdays: readonly WeekdayId[];
	shift: { start: number; end: number };
}

/** Hours it takes to ask about work and get hired. */
export const APPLY_HOURS = 1;

const WEEKDAYS_ONLY: readonly WeekdayId[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

export const JOBS: readonly Job[] = [
	{
		id: 'barista',
		locationId: 'cafe',
		title: 'Barista',
		description: 'Pulling espresso, steaming milk and remembering the regulars’ orders.',
		hourlyPay: 14,
		workdays: WEEKDAYS_ONLY,
		shift: { start: 7, end: 15 }
	},
	{
		id: 'office-clerk',
		locationId: 'office',
		title: 'Office Clerk',
		description: 'Filing, data entry, and answering the phone nobody else wants to answer.',
		hourlyPay: 20,
		workdays: WEEKDAYS_ONLY,
		shift: { start: 9, end: 17 }
	},
	{
		id: 'bartender',
		locationId: 'bar',
		title: 'Bartender',
		description: 'Pouring drinks, wiping the counter, and listening to whoever sits at it.',
		hourlyPay: 16,
		workdays: ['thursday', 'friday', 'saturday'],
		shift: { start: 18, end: 24 }
	}
];

export function getJob(id: string | null | undefined): Job | null {
	if (!id) return null;
	return JOBS.find((j) => j.id === id) ?? null;
}

export function jobsAt(locationId: string): Job[] {
	return JOBS.filter((j) => j.locationId === locationId);
}

export function isWorkday(job: Job, day: number): boolean {
	return job.workdays.includes(weekday(day).id);
}

/** Whether `hour` on `day` falls inside one of the job's shifts. */
export function isDuringShift(job: Job, day: number, hour: number): boolean {
	return isWorkday(job, day) && hour >= job.shift.start && hour < job.shift.end;
}

/** Minutes left in the shift from `hour:minute` — what a Work click covers. */
export function minutesLeftInShift(job: Job, hour: number, minute: number): number {
	return Math.max(0, job.shift.end * 60 - (hour * 60 + minute));
}

/** Pay for `minutes` of work, to the cent. */
export function payFor(job: Job, minutes: number): number {
	return Math.round((minutes / 60) * job.hourlyPay * 100) / 100;
}

const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

/** "07:00–15:00" */
export function shiftLabel(job: Job): string {
	return `${pad(job.shift.start)}–${pad(job.shift.end)}`;
}

/** "Mon–Fri", or "Thu, Fri, Sat" when the days aren't a run. */
export function workdaysLabel(job: Job): string {
	const indexes = job.workdays
		.map((id) => WEEKDAYS.findIndex((w) => w.id === id))
		.sort((a, b) => a - b);
	const isRun = indexes.every((v, i) => i === 0 || v === indexes[i - 1] + 1);
	if (isRun && indexes.length > 2) {
		return `${WEEKDAYS[indexes[0]].short}–${WEEKDAYS[indexes[indexes.length - 1]].short}`;
	}
	return indexes.map((i) => WEEKDAYS[i].short).join(', ');
}

/**
 * The next time this job's shift starts, from `day`/`hour`. A shift already
 * under way counts as now. Null only if the job has no workdays.
 */
export function nextShift(job: Job, day: number, hour: number): { day: number; hour: number } | null {
	if (isDuringShift(job, day, hour)) return { day, hour };
	for (let offset = 0; offset <= WEEKDAYS.length; offset++) {
		const d = day + offset;
		if (!isWorkday(job, d)) continue;
		if (offset === 0 && hour >= job.shift.start) continue;
		return { day: d, hour: job.shift.start };
	}
	return null;
}
