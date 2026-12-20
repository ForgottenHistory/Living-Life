/**
 * Side hustles: money for free hours, no job needed. Shared by client and
 * server; `employmentService.hustle()` runs them.
 *
 * - **Courier**: pick up a takeaway order at Noodle Lantern, ride it across
 *   town and come back. Pays per run, plus a tip; a little fitness.
 * - **Busking** in the park: tips scale with creativity and charisma,
 *   randomised, better when the park is busy. Daytime and evening only.
 *
 * Each moves the clock (`spendTime`) and rolls an encounter where you end up,
 * like waiting.
 */
import { phaseAt, type PhaseId } from './clock';
import type { SkillId } from './skills';

export type HustleId = 'courier' | 'busking';

export interface Hustle {
	id: HustleId;
	title: string;
	description: string;
	/** Minutes it takes. */
	minutes: number;
	/** Where it starts (a location id); it must be open. */
	locationId: string;
	/** Hours you can start, `[start, end)`, and it must be over by `end`. */
	hours: { start: number; end: number };
	/** Skill experience per run. */
	skillXp: Partial<Record<SkillId, number>>;
	/** For the scenario: what you were doing. */
	activity: string;
	/** For the time-passing screen. */
	label: string;
}

export const HUSTLES: readonly Hustle[] = [
	{
		id: 'courier',
		title: 'Courier run',
		description: 'Pick up a takeaway order at the counter, ride it across town, and come back.',
		minutes: 60,
		locationId: 'ramen',
		hours: { start: 10, end: 23 },
		skillXp: { fitness: 5 },
		activity: 'has just got back from a delivery run on a bike, still a bit out of breath',
		label: 'Out on a delivery…'
	},
	{
		id: 'busking',
		title: 'Busk',
		description: 'Find a spot by the path, open the case, and play for whoever walks by.',
		minutes: 120,
		locationId: 'park',
		hours: { start: 8, end: 22 },
		skillXp: { creativity: 8, charisma: 3 },
		activity: 'has been busking here, playing for passers-by with an open case for tips',
		label: 'Busking…'
	}
];

/** Courier pay per run, and the most a tip adds on top (random). */
export const COURIER_PAY = 12;
export const COURIER_TIP_MAX = 6;

/** Busking tips: a base, plus per level of creativity and charisma, per run. */
export const BUSK_BASE = 6;
export const BUSK_PER_CREATIVITY = 5;
export const BUSK_PER_CHARISMA = 2;
/** The random spread on busking tips: a run earns between these times the expected amount. */
export const BUSK_LUCK = { min: 0.5, max: 1.5 } as const;
/** How busy the park is: busking tips scale with it. */
export const BUSK_CROWD: Record<PhaseId, number> = { morning: 0.7, afternoon: 1, evening: 1.3, night: 0 };

export function getHustle(id: string | null | undefined): Hustle | null {
	if (!id) return null;
	return HUSTLES.find((h) => h.id === id) ?? null;
}

/** Whether a hustle can start at `hour:minute` (and be over in its hours). */
export function hustleOpenAt(hustle: Hustle, hour: number, minute: number): boolean {
	const start = hour * 60 + minute;
	return hour >= hustle.hours.start && start + hustle.minutes <= hustle.hours.end * 60;
}

/** What busking is expected to earn now, before luck. */
export function expectedBuskTips(levels: { creativity: number; charisma: number }, hour: number): number {
	const crowd = BUSK_CROWD[phaseAt(hour).id];
	return (BUSK_BASE + BUSK_PER_CREATIVITY * levels.creativity + BUSK_PER_CHARISMA * levels.charisma) * crowd;
}

/** "07:00–23:00" */
export function hustleHoursLabel(hustle: Hustle): string {
	const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
	return `${pad(hustle.hours.start)}–${pad(hustle.hours.end)}`;
}
