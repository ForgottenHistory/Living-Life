/**
 * Night classes at the college: one course per trainable skill. Enrolling
 * costs the fee up front and signs you up for the course's next
 * `weeks × weekdays` sessions; each session you attend (at the college,
 * inside its hours, like a work shift) grants experience by the minute.
 * When the last session is over the course ends (`courses` catch-up) with a
 * bonus scaled by how many sessions you made. Missing one just loses its
 * experience. Shared by client and server; enrollments live in
 * `course_enrollments`.
 */
import { WEEKDAYS, weekday, type WeekdayId } from './clock';
import type { SkillId } from './skills';

export const COLLEGE_LOCATION_ID = 'college';

export interface Course {
	id: string;
	name: string;
	skill: SkillId;
	blurb: string;
	weekdays: readonly WeekdayId[];
	/** Session hours, inside one day and inside the college's opening hours. */
	session: { start: number; end: number };
	weeks: number;
	price: number;
	/** Experience for attending a whole session (less if you arrive late). */
	sessionXp: number;
	/** Experience at the end for attending every session, scaled by the share attended. */
	completionXp: number;
}

export const COURSES: readonly Course[] = [
	{
		id: 'logic-programming',
		name: 'Intro to Programming',
		skill: 'logic',
		blurb: 'Variables, loops and a lot of patient debugging.',
		weekdays: ['monday', 'wednesday'],
		session: { start: 18, end: 20 },
		weeks: 3,
		price: 240,
		sessionXp: 50,
		completionXp: 150
	},
	{
		id: 'creativity-drawing',
		name: 'Life Drawing',
		skill: 'creativity',
		blurb: 'Charcoal, easels, and a model who holds very still.',
		weekdays: ['tuesday', 'thursday'],
		session: { start: 18, end: 20 },
		weeks: 3,
		price: 200,
		sessionXp: 50,
		completionXp: 150
	},
	{
		id: 'charisma-speaking',
		name: 'Public Speaking',
		skill: 'charisma',
		blurb: 'Stand up, speak up, and stop saying "um".',
		weekdays: ['wednesday', 'friday'],
		session: { start: 19, end: 21 },
		weeks: 3,
		price: 220,
		sessionXp: 50,
		completionXp: 150
	},
	{
		id: 'cooking-basics',
		name: 'Kitchen Basics',
		skill: 'cooking',
		blurb: 'Knife skills, sauces and timing, in the teaching kitchen.',
		weekdays: ['tuesday', 'saturday'],
		session: { start: 14, end: 17 },
		weeks: 2,
		price: 180,
		sessionXp: 60,
		completionXp: 120
	}
];

export function getCourse(id: string): Course | null {
	return COURSES.find((c) => c.id === id) ?? null;
}

export function sessionsTotal(course: Course): number {
	return course.weeks * course.weekdays.length;
}

export function isSessionDay(course: Course, day: number): boolean {
	return course.weekdays.includes(weekday(day).id);
}

export function isDuringSession(course: Course, day: number, hour: number): boolean {
	return isSessionDay(course, day) && hour >= course.session.start && hour < course.session.end;
}

export function minutesLeftInSession(course: Course, hour: number, minute: number): number {
	return Math.max(0, course.session.end * 60 - (hour * 60 + minute));
}

export function sessionMinutes(course: Course): number {
	return (course.session.end - course.session.start) * 60;
}

/** Experience for attending `minutes` of a session. */
export function sessionXpFor(course: Course, minutes: number): number {
	return Math.round((course.sessionXp * minutes) / sessionMinutes(course));
}

/**
 * The day of the last session if you enrol at `day`/`hour`: the next
 * sessionsTotal sessions, counting today's if it hasn't ended yet.
 */
export function lastSessionDay(course: Course, day: number, hour: number): number {
	let left = sessionsTotal(course);
	let d = day;
	for (;;) {
		if (isSessionDay(course, d) && (d > day || hour < course.session.end)) {
			left--;
			if (left === 0) return d;
		}
		d++;
	}
}

/** Whether a course whose last session is on `endDay` is over at `day`/`hour`. */
export function courseOver(course: Course, endDay: number, day: number, hour: number): boolean {
	return day > endDay || (day === endDay && hour >= course.session.end);
}

const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

/** "Mon, Wed 18:00–20:00" */
export function scheduleLabel(course: Course): string {
	const days = course.weekdays.map((id) => WEEKDAYS.find((w) => w.id === id)?.short ?? id).join(', ');
	return `${days} ${pad(course.session.start)}–${pad(course.session.end)}`;
}
