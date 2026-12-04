import { db } from '../db';
import { games } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { gameService, GameActionError } from './gameService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { addHours, addMinutes, hourLabel, weekdayLabel } from '$lib/game/clock';
import { getLocation, isOpenAt } from '$lib/game/city';
import {
	APPLY_HOURS,
	getJob,
	isDuringShift,
	minutesLeftInShift,
	nextShift,
	payFor
} from '$lib/game/jobs';

export interface WorkResult {
	game: Game;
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
	async apply(gameId: number, userId: number, jobId: string): Promise<Game | null> {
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

		const next = addHours(game.day, game.hour, APPLY_HOURS);
		const [updated] = await db
			.update(games)
			// An hour passes asking around; whoever was here has moved on.
			.set({
				jobId: job.id,
				day: next.day,
				hour: next.hour,
				...NO_ENCOUNTER,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return updated;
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

		// Paid by the minute: turning up at 09:40 for a 09:00 shift costs you 40.
		const minutes = minutesLeftInShift(job, game.hour, game.minute);
		const earned = payFor(job, minutes);
		const next = addMinutes(game.day, game.hour, game.minute, minutes);

		const [updated] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				minute: next.minute,
				money: Math.round((game.money + earned) * 100) / 100,
				// The end of a shift may find someone at your workplace.
				...(await encounterService.roll(userId, job.locationId)),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return { game: updated, minutes, earned };
	}
}

export const employmentService = new EmploymentService();
