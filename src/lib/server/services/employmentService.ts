import { db } from '../db';
import { games, workedShifts } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { gameService, GameActionError, type ActionResult } from './gameService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { NO_CAREER } from './careerService';

import { peopleService } from './peopleService';
import { MINUTES_PER_HOUR, hourLabel, weekdayLabel } from '$lib/game/clock';
import { STARVING_AT, spendTime } from '$lib/game/needs';
import { getLocation, isOpenAt } from '$lib/game/city';
import { formatMoney } from '$lib/game/money';
import { skillLevels, type SkillId } from '$lib/game/skills';
import {
	APPLY_HOURS,
	LATE_GRACE_MINUTES,
	PERFORMANCE_AFTER_PROMOTION,
	PERFORMANCE_FULL_SHIFT,
	PERFORMANCE_LATE_PENALTY,
	PERFORMANCE_MAX,
	PERFORMANCE_START,
	PERFORMANCE_WORN_OUT_PENALTY,
	WORN_OUT_FATIGUE,
	WORN_OUT_HUNGER,
	absMinutes,
	clampRank,
	getCareer,
	getJob,
	isDuringShift,
	jobAtRank,
	jobFor,
	minutesLeftInShift,
	nextShift,
	payFor,
	promotionNeeds,
	shiftMinutes,
	type Career
} from '$lib/game/jobs';
import {
	BUSK_LUCK,
	COURIER_PAY,
	COURIER_TIP_MAX,
	expectedBuskTips,
	getHustle,
	hustleOpenAt
} from '$lib/game/hustles';
import { miniGamePerformance } from '$lib/game/minigames';

export interface WorkResult extends ActionResult {
	minutes: number;
	earned: number;
	/** How work went, for the notice: performance, and a promotion if there was one. */
	careerNote: string;
	/** The new title, when the shift ended in a promotion. */
	promotedTo: string | null;
}

export interface HustleResult extends ActionResult {
	earned: number;
}

/** Add `xp` to several skills in turn: the skills column to set. */
export async function gainSkills(game: Game, xp: Partial<Record<SkillId, number>>, scale = 1): Promise<string> {
	let current = game;
	for (const [id, amount] of Object.entries(xp) as [SkillId, number][]) {
		const gained = Math.round(amount * scale);
		if (gained <= 0) continue;
		const { skills } = await lifeService.gainSkill(current, id, gained);
		current = { ...current, skills };
	}
	return current.skills;
}

/**
 * Jobs: finding one, leaving one, and working shifts. Every life starts
 * unemployed. One job at a time; hiring is instant for now.
 */
class EmploymentService {
	/**
	 * Ask about work and get hired. You have to be at the job's location while
	 * it's open, and not already employed. Costs APPLY_HOURS.
	 */
	async apply(gameId: number, userId: number, jobId: string): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const job = getJob(jobId);
		if (!job) {
			throw new GameActionError('No such job', 400);
		}

		const current = jobFor(game);
		if (current) {
			throw new GameActionError(
				current.id === job.id
					? 'You already work here'
					: `You already work as a ${current.title}. Quit first to take another job.`,
				409
			);
		}

		const place = getLocation(job.locationId);
		if (game.locationId !== job.locationId) {
			throw new GameActionError(`You need to be at ${place.name} to ask about that job`, 400);
		}
		if (!isOpenAt(place, game.hour)) {
			throw new GameActionError(`${place.name} is closed — there's nobody to ask`, 409);
		}

		const spent = spendTime(game, APPLY_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			// An hour passes asking around; whoever was here has moved on.
			.set({
				jobId: job.id,
				jobRank: 0,
				jobPerformance: PERFORMANCE_START,
				jobMisses: 0,
				rankShifts: 0,
				// Shifts are watched from here: one already under way isn't yours to miss
				jobSince: absMinutes(spent.set.day, spent.set.hour, spent.set.minute),
				careerCheckedTo: absMinutes(spent.set.day, spent.set.hour, spent.set.minute),
				...NO_ENCOUNTER,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Your new coworkers (or the old ones, back at a job you had before)
		await peopleService.hire(updated, userId);
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/**
	 * Start in a job someone got you by email (a recruiter, mailService): at
	 * `rank`, from anywhere, taking no time. The job you had, if any, is left.
	 */
	async startAt(game: Game, userId: number, careerId: string, rank: number): Promise<Game> {
		const career = getCareer(careerId);
		if (!career) throw new GameActionError('That job is gone', 409);
		if (game.jobId === career.id) throw new GameActionError('You already work there', 409);
		if (jobFor(game)) await this.quit(game.id, userId);
		const job = jobAtRank(career, rank);
		const now = absMinutes(game.day, game.hour, game.minute);
		const [updated] = await db
			.update(games)
			.set({ ...NO_CAREER, jobId: career.id, jobRank: job.rank, jobSince: now, careerCheckedTo: now, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		await peopleService.hire(updated, userId);
		await lifeService.log(updated, 'career', `Started as ${job.title} at ${getLocation(job.locationId).name}. ${formatMoney(job.hourlyPay)} an hour.`, 'good');
		return updated;
	}

	/** Whether you've already clocked out of today's shift at the job you hold. */
	async workedToday(game: Game): Promise<boolean> {
		if (!game.jobId) return false;
		const [row] = await db
			.select({ id: workedShifts.id })
			.from(workedShifts)
			.where(and(eq(workedShifts.gameId, game.id), eq(workedShifts.careerId, game.jobId), eq(workedShifts.day, game.day)))
			.limit(1);
		return row !== undefined;
	}

	/** Leave your job. Takes no time. */
	async quit(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const job = jobFor(game);
		if (!job) {
			throw new GameActionError("You don't have a job", 400);
		}

		const [updated] = await db
			.update(games)
			// Your rank goes with the job: coming back means starting at the bottom
			.set({ ...NO_CAREER, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'career', `Quit your job as ${job.title} at ${getLocation(job.locationId).name}.`, 'neutral');

		// They're former coworkers now
		await peopleService.quit(updated, game.jobId);
		return updated;
	}

	/**
	 * Work the rest of the current shift. You must be at the workplace during
	 * your shift; arriving late means fewer hours and less pay. You clock out
	 * at `endHour` (default: the shift's end), so leaving early means less pay
	 * and a smaller share of the shift's performance. One go per shift: once
	 * you've clocked out, today's shift is done. Paid on the spot.
	 * `miniGame` is the shift's mini game score (0-1), null when skipped: a
	 * good one adds performance (`miniGamePerformance`).
	 */
	async work(gameId: number, userId: number, miniGame: number | null = null, endHour: number | null = null): Promise<WorkResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const job = jobFor(game);
		const career = getCareer(game.jobId);
		if (!job || !career) {
			throw new GameActionError("You don't have a job", 400);
		}
		if (game.locationId !== job.locationId) {
			throw new GameActionError(`Your job is at ${getLocation(job.locationId).name}`, 400);
		}
		if (!isDuringShift(job, game.day, game.hour)) {
			const upcoming = nextShift(job, game.day, game.hour);
			const when = upcoming
				? ` Your next shift starts ${upcoming.day === game.day ? 'today' : weekdayLabel(upcoming.day)} at ${hourLabel(upcoming.hour)}.`
				: '';
			throw new GameActionError(`You're not on shift right now.${when}`, 409);
		}
		if (game.hunger >= STARVING_AT) {
			throw new GameActionError("You're too hungry to work. Eat something first.", 409);
		}

		if (await this.workedToday(game)) throw new GameActionError("You've already clocked out of today's shift", 409);

		const clockOut = endHour ?? job.shift.end;
		if (!Number.isInteger(clockOut) || clockOut <= game.hour || clockOut > job.shift.end) {
			throw new GameActionError(`Clock out on the hour, after now and by ${hourLabel(job.shift.end)}`, 400);
		}

		// Paid by the minute: turning up at 09:40 for a 09:00 shift costs you 40,
		// and so does leaving 40 minutes early.
		const minutes = minutesLeftInShift(job, game.hour, game.minute) - (job.shift.end - clockOut) * MINUTES_PER_HOUR;
		const earned = payFor(job, minutes);
		const spent = spendTime(game, minutes);

		// Performance: the shift's share of a full one, less a penalty for
		// turning up late; turning up ravenous or exhausted shows.
		const whole = shiftMinutes(job);
		const late = game.hour * MINUTES_PER_HOUR + game.minute - job.shift.start * MINUTES_PER_HOUR > LATE_GRACE_MINUTES;
		const leftEarly = clockOut < job.shift.end;
		let change = Math.round(PERFORMANCE_FULL_SHIFT * Math.min(1, minutes / (whole - (late ? 0 : LATE_GRACE_MINUTES))));
		if (late) change -= PERFORMANCE_LATE_PENALTY;
		const reasons: string[] = [];
		if (late) reasons.push('late');
		if (leftEarly) reasons.push('left early');
		if (game.hunger >= WORN_OUT_HUNGER) {
			change -= PERFORMANCE_WORN_OUT_PENALTY;
			reasons.push('starving');
		}
		if (game.fatigue >= WORN_OUT_FATIGUE) {
			change -= PERFORMANCE_WORN_OUT_PENALTY;
			reasons.push('exhausted');
		}
		const bonus = miniGamePerformance(miniGame);
		if (bonus > 0) {
			change += bonus;
			reasons.push(`+${bonus} for a sharp shift`);
		}
		const end = await this.shiftEnd(game, career, { minutes, change, reasons });

		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money + earned) * 100) / 100,
				...end.set,
				// The end of a shift may find someone at your workplace (not if you passed out).
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, job.locationId, `worked:${job.id}`, spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// The missed-shift catch-up counts this day as worked
		await db.insert(workedShifts).values({
			gameId,
			careerId: career.id,
			rank: job.rank,
			day: game.day,
			hour: game.hour,
			minute: game.minute,
			minutes,
			earned,
			performanceChange: change,
			createdAt: new Date()
		});
		await this.announcePromotion(updated, end.promotedTo);

		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return {
			game: await lifeService.catchUp(updated, userId),
			passedOut: spent.passedOut,
			minutes,
			earned,
			careerNote: end.note,
			promotedTo: end.promotedTo
		};
	}

	/**
	 * What the end of a shift comes to for your career: performance, the skills
	 * by the hour worked, and the promotion once the next rank's needs are all
	 * met. `shifts` is how many it counts as (a project landed at the office
	 * counts extra). Returns the columns to set and a line for the notice.
	 */
	async shiftEnd(
		game: Game,
		career: Career,
		shift: { minutes: number; change: number; reasons: string[]; shifts?: number }
	): Promise<{ set: Partial<Game>; promotedTo: string | null; note: string }> {
		const after = Math.max(0, Math.min(PERFORMANCE_MAX, game.jobPerformance + shift.change));
		let performance = after;
		let rankShifts = game.rankShifts + (shift.shifts ?? 1);
		// The career's skills, by the hour worked
		const skills = await gainSkills(game, career.skillXp, shift.minutes / MINUTES_PER_HOUR);

		// Promotion at the end of the shift, once the next rank's needs are all met
		let rank = clampRank(career, game.jobRank);
		let promotedTo: string | null = null;
		const needs = promotionNeeds({ jobId: career.id, jobRank: rank, jobPerformance: performance, rankShifts, skills });
		if (needs.length > 0 && needs.every((n) => n.met)) {
			rank += 1;
			promotedTo = jobAtRank(career, rank).title;
			performance = PERFORMANCE_AFTER_PROMOTION;
			rankShifts = 0;
		}
		const why = shift.reasons.length > 0 ? ` (${shift.reasons.join(', ')})` : '';
		const note = `Performance ${Math.round(game.jobPerformance)} → ${Math.round(after)}${why}.`;
		return {
			set: { jobRank: rank, jobPerformance: performance, jobMisses: 0, rankShifts, skills },
			promotedTo,
			note: promotedTo ? `${note} You've been promoted to ${promotedTo}!` : note
		};
	}

	/** The feed's line for a promotion, if there was one. */
	async announcePromotion(game: Game, promotedTo: string | null): Promise<void> {
		const job = jobFor(game);
		if (!promotedTo || !job) return;
		await lifeService.log(
			game,
			'career',
			`Promoted to ${promotedTo} at ${getLocation(job.locationId).name}! ${formatMoney(job.hourlyPay)} an hour from now on.`,
			'good'
		);
	}

	/**
	 * A side hustle (`$lib/game/hustles.ts`): no job needed, just free time.
	 * Each starts at its own place (courier runs at Noodle Lantern,
	 * busking in the park), while it's open. Pays on the spot, grants a little
	 * skill, and rolls an encounter where you end up, like waiting.
	 */
	async hustle(gameId: number, userId: number, hustleId: string): Promise<HustleResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const hustle = getHustle(hustleId);
		if (!hustle) throw new GameActionError('No such side hustle', 400);
		const here = getLocation(game.locationId);
		if (game.locationId !== hustle.locationId) {
			throw new GameActionError(`You can only do that at ${getLocation(hustle.locationId).name}`, 400);
		}
		if (!here.isPublic) {
			throw new GameActionError('You need to be out in the city for that', 400);
		}
		if (!isOpenAt(here, game.hour)) throw new GameActionError(`${here.name} is closed`, 409);
		if (!hustleOpenAt(hustle, game.hour, game.minute)) {
			throw new GameActionError(
				`Not at this hour: from ${hourLabel(hustle.hours.start)}, done by ${hourLabel(hustle.hours.end)}`,
				409
			);
		}
		if (game.hunger >= STARVING_AT) {
			throw new GameActionError("You're too hungry for that. Eat something first.", 409);
		}

		let earned: number;
		if (hustle.id === 'busking') {
			const levels = skillLevels(game.skills);
			const luck = BUSK_LUCK.min + Math.random() * (BUSK_LUCK.max - BUSK_LUCK.min);
			earned = Math.round(expectedBuskTips(levels, game.hour) * luck * 100) / 100;
		} else {
			earned = Math.round((COURIER_PAY + Math.random() * COURIER_TIP_MAX) * 100) / 100;
		}

		const spent = spendTime(game, hustle.minutes);
		const skills = await gainSkills(game, hustle.skillXp);
		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money + earned) * 100) / 100,
				skills,
				// Whoever was here has moved on; you may come back to someone new.
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, `hustled:${hustle.id}`, spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, earned };
	}
}

export const employmentService = new EmploymentService();
