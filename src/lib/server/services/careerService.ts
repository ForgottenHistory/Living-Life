import { db } from '../db';
import { workedShifts } from '../db/schema';
import { and, eq, gte, lte } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { lifeService, registerCatchUp } from './lifeService';
import { MINUTES_PER_DAY, weekdayLabel } from '$lib/game/clock';
import { getLocation } from '$lib/game/city';
import {
	FIRED_AFTER_MISSES,
	PERFORMANCE_MISSED_SHIFT,
	PERFORMANCE_START,
	absMinutes,
	isWorkday,
	jobFor
} from '$lib/game/jobs';

/** The career columns of someone who has none (quit, fired). */
export const NO_CAREER = {
	jobId: null,
	jobRank: 0,
	jobPerformance: PERFORMANCE_START,
	jobMisses: 0,
	rankShifts: 0,
	jobSince: null,
	careerCheckedTo: null
} as const;

/** Days on which a shift was worked in this life, between two days (inclusive). */
async function workedDays(gameId: number, fromDay: number, toDay: number): Promise<Set<number>> {
	const rows = await db
		.select({ day: workedShifts.day })
		.from(workedShifts)
		.where(and(eq(workedShifts.gameId, gameId), gte(workedShifts.day, fromDay), lte(workedShifts.day, toDay)));
	return new Set(rows.map((r) => r.day));
}

/**
 * Missed shifts. Every shift of your job that ended since the last check
 * (`careerCheckedTo`), started after you were hired (`jobSince`), and has no
 * `worked_shifts` row for its day counts as missed: performance down by
 * PERFORMANCE_MISSED_SHIFT, `jobMisses` up, and FIRED_AFTER_MISSES in a row
 * gets you fired. Idempotent: `careerCheckedTo` moves to now.
 */
registerCatchUp('careers', async (game: Game) => {
	const job = jobFor(game);
	const now = absMinutes(game.day, game.hour, game.minute);
	if (!job) {
		return game.careerCheckedTo !== null || game.jobSince !== null ? { jobSince: null, careerCheckedTo: null } : undefined;
	}
	// Saves from before careers: start watching from now
	if (game.jobSince === null || game.careerCheckedTo === null) {
		return { jobSince: game.jobSince ?? now, careerCheckedTo: now };
	}
	if (now <= game.careerCheckedTo) return;

	const since = game.jobSince;
	const from = game.careerCheckedTo;
	const firstDay = Math.floor(from / MINUTES_PER_DAY) + 1;
	const worked = await workedDays(game.id, firstDay, game.day);

	let performance = game.jobPerformance;
	let misses = game.jobMisses;
	const place = getLocation(job.locationId).name;
	for (let day = firstDay; day <= game.day; day++) {
		if (!isWorkday(job, day)) continue;
		const start = absMinutes(day, job.shift.start);
		const end = absMinutes(day, job.shift.end);
		if (end <= from || end > now || start < since) continue;
		if (worked.has(day)) continue;

		performance = Math.max(0, performance - PERFORMANCE_MISSED_SHIFT);
		misses += 1;
		const at = { day: end >= absMinutes(day + 1, 0) ? day + 1 : day, hour: job.shift.end % 24, minute: 0 };
		if (misses >= FIRED_AFTER_MISSES) {
			await lifeService.log(
				game,
				'career',
				`Fired from ${place}: you missed ${misses} shifts in a row as ${job.title}. Time to find another job.`,
				'bad',
				at
			);
			return { ...NO_CAREER };
		}
		await lifeService.log(
			game,
			'career',
			`Missed your ${weekdayLabel(day)} shift as ${job.title}. Performance down to ${Math.round(performance)}. ${FIRED_AFTER_MISSES - misses} more in a row and you're fired.`,
			'bad',
			at
		);
	}
	return { jobPerformance: performance, jobMisses: misses, careerCheckedTo: now };
});
