import { db } from '../db';
import { games } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { gameService, GameActionError, type ActionResult } from './gameService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { peopleService } from './peopleService';
import { MINUTES_PER_HOUR, hourLabel, weekdayLabel } from '$lib/game/clock';
import { STARVING_AT, spendTime } from '$lib/game/needs';
import { getLocation, isOpenAt } from '$lib/game/city';
import {
	APPLY_HOURS,
	getJob,
	isDuringShift,
	minutesLeftInShift,
	nextShift,
	payFor
} from '$lib/game/jobs';

export interface WorkResult extends ActionResult {
	minutes: number;
	earned: number;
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

		const current = getJob(game.jobId);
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

	/** Leave your job. Takes no time. */
	async quit(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		if (!getJob(game.jobId)) {
			throw new GameActionError("You don't have a job", 400);
		}

		const [updated] = await db
			.update(games)
			.set({ jobId: null, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		// They're former coworkers now
		await peopleService.quit(updated, game.jobId);
		return updated;
	}

	/**
	 * Work the rest of the current shift. You must be at the workplace during
	 * your shift; arriving late means fewer hours and less pay. Paid on the spot.
	 */
	async work(gameId: number, userId: number): Promise<WorkResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const job = getJob(game.jobId);
		if (!job) {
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

		// Paid by the minute: turning up at 09:40 for a 09:00 shift costs you 40.
		const minutes = minutesLeftInShift(job, game.hour, game.minute);
		const earned = payFor(job, minutes);
		const spent = spendTime(game, minutes);

		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money + earned) * 100) / 100,
				// The end of a shift may find someone at your workplace (not if you passed out).
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, job.locationId, `worked:${job.id}`, spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, minutes, earned };
	}
}

export const employmentService = new EmploymentService();
