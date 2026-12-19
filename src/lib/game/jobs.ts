/**
 * Careers. Prebuilt like the city: each belongs to a location, and you find it
 * by going there and asking. Shared by client and server.
 *
 * A career is a ladder of ranks (`CAREERS`); the rank sets title, pay, shift
 * and workdays. `games.jobId` stores the career id (null = unemployed) and
 * `games.jobRank` the rung, 0 being where everyone starts. As with locations,
 * renaming is free but changing or removing an id strands saves holding it —
 * `getJob()` returns null for an unknown id, which reads as unemployed.
 *
 * A `Job` is one rung of a career, flattened (what the city page shows and
 * `employmentService` works): `getJob(id)` is the entry rank, `jobFor(game)`
 * the rank you hold.
 *
 * Shifts stay within one day (`end` <= 24) so "which day's shift is this" never
 * needs answering. Each shift must also sit inside its location's opening hours.
 */
import { MINUTES_PER_DAY, MINUTES_PER_HOUR, WEEKDAYS, weekday, type WeekdayId } from './clock';
import { skillLabel, skillLevel, type SkillId } from './skills';

/** What it takes to be promoted *into* a rank. */
export interface RankRequirement {
	/** Performance (0-100) needed at the end of a shift. */
	performance: number;
	/** Shifts worked at the rank below. */
	shifts: number;
	/** Skill levels needed ($lib/game/skills.ts). */
	skills: Partial<Record<SkillId, number>>;
}

export interface Rank {
	title: string;
	/** Falls back to the career's description. */
	description?: string;
	hourlyPay: number;
	workdays: readonly WeekdayId[];
	shift: { start: number; end: number };
	/** Null for the entry rank. */
	requires: RankRequirement | null;
}

export interface Career {
	id: string;
	/** Where the job is — a location id from city.ts. */
	locationId: string;
	/** The career as a field: "Hospitality", "Business". */
	field: string;
	description: string;
	/** Skill experience per hour worked, by skill. */
	skillXp: Partial<Record<SkillId, number>>;
	ranks: readonly Rank[];
}

export interface Job {
	/** The career id (what `games.jobId` holds). */
	id: string;
	locationId: string;
	title: string;
	description: string;
	hourlyPay: number;
	workdays: readonly WeekdayId[];
	shift: { start: number; end: number };
	/** 0-based rung on the career's ladder. */
	rank: number;
}

/** Hours it takes to ask about work and get hired. */
export const APPLY_HOURS = 1;

// ── Performance ──────────────────────────────────────────────────────────────

/** Performance on being hired, and after a promotion (a fresh start at the new rank). */
export const PERFORMANCE_START = 50;
export const PERFORMANCE_AFTER_PROMOTION = 50;
export const PERFORMANCE_MAX = 100;
/** A full shift worked on time. */
export const PERFORMANCE_FULL_SHIFT = 6;
/** Minutes late that still count as on time. */
export const LATE_GRACE_MINUTES = 15;
/** Taken off a late shift's (pro-rated) gain. */
export const PERFORMANCE_LATE_PENALTY = 3;
/** Working while ravenous or exhausted (each). */
export const PERFORMANCE_WORN_OUT_PENALTY = 3;
/** Hunger / fatigue from which you count as worn out at work (the "pressing" levels in needs.ts). */
export const WORN_OUT_HUNGER = 85;
export const WORN_OUT_FATIGUE = 90;
/** A shift that ended without you. */
export const PERFORMANCE_MISSED_SHIFT = 12;
/** Missed shifts in a row that get you fired. */
export const FIRED_AFTER_MISSES = 3;

const WEEKDAYS_ONLY: readonly WeekdayId[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const WEEKENDS_IN: readonly WeekdayId[] = ['wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export const CAREERS: readonly Career[] = [
	{
		id: 'barista',
		locationId: 'cafe',
		field: 'Hospitality',
		description: 'Pulling espresso, steaming milk and remembering the regulars’ orders.',
		skillXp: { cooking: 3, charisma: 2 },
		ranks: [
			{ title: 'Barista', hourlyPay: 14, workdays: WEEKDAYS_ONLY, shift: { start: 7, end: 15 }, requires: null },
			{
				title: 'Senior Barista',
				description: 'Training the new starters and handling the morning rush on the machine.',
				hourlyPay: 17,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 7, end: 15 },
				requires: { performance: 65, shifts: 5, skills: { cooking: 1 } }
			},
			{
				title: 'Shift Lead',
				description: 'Running the floor for a shift: the rota, the till, the complaints.',
				hourlyPay: 21,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 7, end: 15 },
				requires: { performance: 70, shifts: 8, skills: { cooking: 2, charisma: 2 } }
			},
			{
				title: 'Assistant Manager',
				description: 'Ordering stock, doing the books, covering when the manager’s away.',
				hourlyPay: 26,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 8, end: 16 },
				requires: { performance: 75, shifts: 10, skills: { cooking: 3, charisma: 3 } }
			},
			{
				title: 'Café Manager',
				description: 'The café is yours to run: the menu, the staff, the numbers.',
				hourlyPay: 32,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 80, shifts: 12, skills: { cooking: 5, charisma: 4 } }
			}
		]
	},
	{
		id: 'office-clerk',
		locationId: 'office',
		field: 'Business',
		description: 'Filing, data entry, and answering the phone nobody else wants to answer.',
		skillXp: { logic: 3, charisma: 1 },
		ranks: [
			{ title: 'Office Clerk', hourlyPay: 20, workdays: WEEKDAYS_ONLY, shift: { start: 9, end: 17 }, requires: null },
			{
				title: 'Analyst',
				description: 'Spreadsheets, reports, and meetings about the reports.',
				hourlyPay: 28,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 65, shifts: 5, skills: { logic: 2 } }
			},
			{
				title: 'Senior Analyst',
				description: 'The one people ask when the numbers don’t add up.',
				hourlyPay: 38,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 70, shifts: 8, skills: { logic: 4 } }
			},
			{
				title: 'Team Lead',
				description: 'A team of six, their deadlines and their problems.',
				hourlyPay: 50,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 75, shifts: 10, skills: { logic: 5, charisma: 3 } }
			},
			{
				title: 'Department Head',
				description: 'A corner office, a budget, and a seat at the Monday meeting.',
				hourlyPay: 68,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 80, shifts: 12, skills: { logic: 6, charisma: 5 } }
			},
			{
				title: 'Executive',
				description: 'Strategy, board meetings and a salary people whisper about.',
				hourlyPay: 95,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 10, end: 18 },
				requires: { performance: 85, shifts: 15, skills: { logic: 8, charisma: 6 } }
			}
		]
	},
	{
		id: 'bartender',
		locationId: 'bar',
		field: 'Nightlife',
		description: 'Pouring drinks, wiping the counter, and listening to whoever sits at it.',
		skillXp: { charisma: 3, creativity: 1 },
		ranks: [
			{ title: 'Bartender', hourlyPay: 16, workdays: ['thursday', 'friday', 'saturday'], shift: { start: 18, end: 24 }, requires: null },
			{
				title: 'Senior Bartender',
				description: 'The busiest end of the bar and the regulars who ask for you by name.',
				hourlyPay: 20,
				workdays: ['wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 18, end: 24 },
				requires: { performance: 65, shifts: 5, skills: { charisma: 2 } }
			},
			{
				title: 'Head Bartender',
				description: 'Writing the cocktail list and running the bar on a Saturday.',
				hourlyPay: 26,
				workdays: WEEKENDS_IN,
				shift: { start: 18, end: 24 },
				requires: { performance: 72, shifts: 8, skills: { charisma: 3, creativity: 2 } }
			},
			{
				title: 'Bar Manager',
				description: 'Suppliers, licences, staff, and the last word on who gets cut off.',
				hourlyPay: 34,
				workdays: WEEKENDS_IN,
				shift: { start: 18, end: 24 },
				requires: { performance: 80, shifts: 10, skills: { charisma: 5, creativity: 3 } }
			}
		]
	},
	{
		id: 'trainer',
		locationId: 'gym',
		field: 'Fitness',
		description: 'Wiping down machines, showing people how the leg press works, and spotting on the bench.',
		skillXp: { fitness: 3, charisma: 1 },
		ranks: [
			{ title: 'Gym Assistant', hourlyPay: 15, workdays: WEEKDAYS_ONLY, shift: { start: 6, end: 14 }, requires: null },
			{
				title: 'Personal Trainer',
				description: 'Clients of your own: programmes, check-ins, and a lot of encouragement.',
				hourlyPay: 24,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 12, end: 20 },
				requires: { performance: 65, shifts: 5, skills: { fitness: 2 } }
			},
			{
				title: 'Senior Trainer',
				description: 'A waiting list of clients and the classes everyone wants to get into.',
				hourlyPay: 34,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 12, end: 20 },
				requires: { performance: 72, shifts: 8, skills: { fitness: 4, charisma: 2 } }
			},
			{
				title: 'Head Coach',
				description: 'Running the training team and the gym’s competition squad.',
				hourlyPay: 46,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 10, end: 18 },
				requires: { performance: 78, shifts: 10, skills: { fitness: 6, charisma: 3 } }
			},
			{
				title: 'Fitness Director',
				description: 'The whole gym: memberships, staff, equipment and the brand.',
				hourlyPay: 60,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 10, end: 18 },
				requires: { performance: 84, shifts: 12, skills: { fitness: 8, charisma: 5, logic: 3 } }
			}
		]
	},
	{
		id: 'chef',
		locationId: 'ramen',
		field: 'Culinary',
		description: 'Washing bowls, chopping spring onions, and watching the cook work the stockpots.',
		skillXp: { cooking: 3, creativity: 1 },
		ranks: [
			{ title: 'Kitchen Porter', hourlyPay: 15, workdays: ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], shift: { start: 11, end: 19 }, requires: null },
			{
				title: 'Line Cook',
				description: 'Noodles, eggs and toppings, bowl after bowl through the rush.',
				hourlyPay: 19,
				workdays: ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 11, end: 19 },
				requires: { performance: 65, shifts: 5, skills: { cooking: 2 } }
			},
			{
				title: 'Sous Chef',
				description: 'The broth is yours to watch now, and the kitchen when the chef’s out.',
				hourlyPay: 27,
				workdays: ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 14, end: 22 },
				requires: { performance: 72, shifts: 8, skills: { cooking: 4, creativity: 2 } }
			},
			{
				title: 'Head Chef',
				description: 'Your own tare, your own specials, and your name on the menu.',
				hourlyPay: 38,
				workdays: ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 14, end: 22 },
				requires: { performance: 78, shifts: 10, skills: { cooking: 6, creativity: 4 } }
			},
			{
				title: 'Executive Chef',
				description: 'A second shop opening across town, and the critics coming to the first.',
				hourlyPay: 52,
				workdays: ['tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 12, end: 20 },
				requires: { performance: 84, shifts: 12, skills: { cooking: 8, creativity: 6 } }
			}
		]
	},
	{
		id: 'promoter',
		locationId: 'club',
		field: 'Nightlife',
		description: 'On the door: checking IDs, keeping the queue moving, and saying no politely.',
		skillXp: { fitness: 2, charisma: 2 },
		ranks: [
			{ title: 'Door Staff', hourlyPay: 20, workdays: ['thursday', 'friday', 'saturday'], shift: { start: 21, end: 24 }, requires: null },
			{
				title: 'Club Promoter',
				description: 'Guest lists, flyers, and getting the right crowd through the door.',
				hourlyPay: 28,
				workdays: ['wednesday', 'thursday', 'friday', 'saturday'],
				shift: { start: 21, end: 24 },
				requires: { performance: 65, shifts: 5, skills: { charisma: 3 } }
			},
			{
				title: 'Head of Promotions',
				description: 'Booking the DJs and filling the place every weekend.',
				hourlyPay: 40,
				workdays: WEEKENDS_IN,
				shift: { start: 21, end: 24 },
				requires: { performance: 75, shifts: 8, skills: { charisma: 5, creativity: 3 } }
			},
			{
				title: 'Club Manager',
				description: 'The Brass Monkey is your club: the door, the bar, the floor, the money.',
				hourlyPay: 60,
				workdays: WEEKENDS_IN,
				shift: { start: 21, end: 24 },
				requires: { performance: 82, shifts: 10, skills: { charisma: 7, creativity: 4, logic: 3 } }
			}
		]
	},
	{
		id: 'realtor',
		locationId: 'realty',
		field: 'Real estate',
		description: 'Answering enquiries, booking viewings and photocopying floor plans.',
		skillXp: { charisma: 2, logic: 2 },
		ranks: [
			{ title: 'Lettings Assistant', hourlyPay: 18, workdays: WEEKDAYS_ONLY, shift: { start: 9, end: 17 }, requires: null },
			{
				title: 'Junior Agent',
				description: 'Showing flats to people who want three bedrooms for the price of one.',
				hourlyPay: 26,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 65, shifts: 5, skills: { charisma: 2 } }
			},
			{
				title: 'Estate Agent',
				description: 'Your own listings, your own buyers, and a commission on every sale.',
				hourlyPay: 38,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 72, shifts: 8, skills: { charisma: 4, logic: 2 } }
			},
			{
				title: 'Senior Agent',
				description: 'The riverside lofts and townhouses, and the clients who can afford them.',
				hourlyPay: 55,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 78, shifts: 10, skills: { charisma: 6, logic: 4 } }
			},
			{
				title: 'Partner',
				description: 'Your name on the sign outside Keystone Realty, and a share of everything.',
				hourlyPay: 85,
				workdays: WEEKDAYS_ONLY,
				shift: { start: 9, end: 17 },
				requires: { performance: 85, shifts: 15, skills: { charisma: 8, logic: 6 } }
			}
		]
	}
];

export function getCareer(id: string | null | undefined): Career | null {
	if (!id) return null;
	return CAREERS.find((c) => c.id === id) ?? null;
}

/** Clamp a stored rank to the career's ladder. */
export function clampRank(career: Career, rank: number | null | undefined): number {
	return Math.max(0, Math.min(career.ranks.length - 1, Math.floor(rank ?? 0)));
}

/** One rung of a career, as a Job. */
export function jobAtRank(career: Career, rank: number): Job {
	const r = clampRank(career, rank);
	const step = career.ranks[r];
	return {
		id: career.id,
		locationId: career.locationId,
		title: step.title,
		description: step.description ?? career.description,
		hourlyPay: step.hourlyPay,
		workdays: step.workdays,
		shift: step.shift,
		rank: r
	};
}

/** Every career's entry rank: what you can apply for. */
export const JOBS: readonly Job[] = CAREERS.map((c) => jobAtRank(c, 0));

/** A career's entry rank, or null for an unknown id. */
export function getJob(id: string | null | undefined): Job | null {
	const career = getCareer(id);
	return career ? jobAtRank(career, 0) : null;
}

/** The job you hold, at your rank, or null when unemployed. */
export function jobFor(game: { jobId: string | null; jobRank?: number | null }): Job | null {
	const career = getCareer(game.jobId);
	return career ? jobAtRank(career, game.jobRank ?? 0) : null;
}

/**
 * The jobs at a location: each career's entry rank, except your own career,
 * shown at your rank (so the Work row's title, pay and shift are yours).
 */
export function jobsAt(locationId: string, game?: { jobId: string | null; jobRank?: number | null }): Job[] {
	return CAREERS.filter((c) => c.locationId === locationId).map((c) =>
		game && game.jobId === c.id ? jobAtRank(c, game.jobRank ?? 0) : jobAtRank(c, 0)
	);
}

/** The rank above `rank`, or null at the top. */
export function nextRank(career: Career, rank: number): Rank | null {
	return career.ranks[clampRank(career, rank) + 1] ?? null;
}

/** One thing a promotion needs, and whether you have it. */
export interface PromotionNeed {
	label: string;
	have: number;
	need: number;
	met: boolean;
}

/**
 * What the next rank needs, each with where you stand; empty at the top.
 * Promotion comes at the end of a shift once every need is met.
 */
export function promotionNeeds(game: {
	jobId: string | null;
	jobRank: number;
	jobPerformance: number;
	rankShifts: number;
	skills: string;
}): PromotionNeed[] {
	const career = getCareer(game.jobId);
	if (!career) return [];
	const next = nextRank(career, game.jobRank);
	if (!next?.requires) return [];
	const { performance, shifts, skills } = next.requires;
	const needs: PromotionNeed[] = [
		{ label: 'Performance', have: Math.round(game.jobPerformance), need: performance, met: game.jobPerformance >= performance },
		{ label: 'Shifts at this rank', have: game.rankShifts, need: shifts, met: game.rankShifts >= shifts }
	];
	for (const [id, level] of Object.entries(skills) as [SkillId, number][]) {
		const have = skillLevel(game.skills, id);
		needs.push({ label: skillLabel(id), have, need: level, met: have >= level });
	}
	return needs;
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

/** Length of a whole shift in minutes. */
export function shiftMinutes(job: Job): number {
	return (job.shift.end - job.shift.start) * MINUTES_PER_HOUR;
}

/** Pay for `minutes` of work, to the cent. */
export function payFor(job: Job, minutes: number): number {
	return Math.round((minutes / 60) * job.hourlyPay * 100) / 100;
}

/** A week's pay at a job, working every shift. */
export function weeklyPay(job: Job): number {
	return Math.round(job.workdays.length * (shiftMinutes(job) / 60) * job.hourlyPay * 100) / 100;
}

/** The clock as one number (minutes since day 1, 00:00), for comparing times across days. */
export function absMinutes(day: number, hour: number, minute = 0): number {
	return (day - 1) * MINUTES_PER_DAY + hour * MINUTES_PER_HOUR + minute;
}

/** Performance as a need tone's id, best to worst, for colouring its bar. */
export function performanceTone(performance: number): 'fine' | 'mild' | 'moderate' | 'pressing' | 'critical' {
	if (performance >= 75) return 'fine';
	if (performance >= 50) return 'mild';
	if (performance >= 30) return 'moderate';
	if (performance >= 15) return 'pressing';
	return 'critical';
}

/** A word for how work thinks you're doing. */
export function performanceWord(performance: number): string {
	if (performance >= 85) return 'Outstanding';
	if (performance >= 70) return 'Strong';
	if (performance >= 50) return 'Steady';
	if (performance >= 30) return 'Slipping';
	if (performance >= 15) return 'Poor';
	return 'On thin ice';
}

const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

/** "07:00–15:00" */
export function shiftLabel(job: Pick<Job, 'shift'>): string {
	return `${pad(job.shift.start)}–${pad(job.shift.end)}`;
}

/** "Mon–Fri", or "Thu, Fri, Sat" when the days aren't a run. */
export function workdaysLabel(job: Pick<Job, 'workdays'>): string {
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
