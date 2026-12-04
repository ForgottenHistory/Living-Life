import { db } from '../db';
import { games } from '../db/schema';
import { eq, and, desc } from 'drizzle-orm';
import type { Game } from '../db/schema';
import {
	DEFAULT_START_HOUR,
	DEFAULT_STARTING_MONEY,
	addHours,
	addMinutes,
	hourLabel,
	minutesUntilWake
} from '$lib/game/clock';
import {
	HOME_LOCATION_ID,
	TRAVEL_HOURS,
	getLocation,
	isKnownLocation,
	isOpenAt
} from '$lib/game/city';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';

// Re-exported so endpoints keep importing it from here.
export { GameActionError };

export interface CreateGameInput {
	cityName: string;
	startingMoney?: number;
}

/**
 * Lives (save games). One is active per user at a time; the rest are paused.
 */
class GameService {
	async getActiveGame(userId: number): Promise<Game | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.userId, userId), eq(games.isActive, true)))
			.orderBy(desc(games.updatedAt))
			.limit(1);
		return game ?? null;
	}

	async getGameById(gameId: number, userId: number): Promise<Game | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		return game ?? null;
	}

	async getAllGames(userId: number): Promise<Game[]> {
		return await db
			.select()
			.from(games)
			.where(eq(games.userId, userId))
			.orderBy(desc(games.updatedAt));
	}

	async createGame(userId: number, input: CreateGameInput): Promise<Game> {
		const cityName = input.cityName.trim();
		if (!cityName) {
			throw new Error('City name is required');
		}

		const money = input.startingMoney ?? DEFAULT_STARTING_MONEY;
		if (!Number.isFinite(money) || money < 0) {
			throw new Error('Starting money must be zero or more');
		}

		return db.transaction((tx) => {
			// Starting a new life pauses any other active one, so "one active game"
			// holds without a second write path.
			tx.update(games)
				.set({ isActive: false })
				.where(and(eq(games.userId, userId), eq(games.isActive, true)))
				.run();

			const [game] = tx
				.insert(games)
				.values({
					userId,
					cityName,
					locationId: HOME_LOCATION_ID,
					isActive: true,
					day: 1,
					hour: DEFAULT_START_HOUR,
				minute: 0,
					money,
					createdAt: new Date(),
					updatedAt: new Date()
				})
				.returning()
				.all();

			return game;
		});
	}

	async setActiveGame(gameId: number, userId: number): Promise<Game | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		return db.transaction((tx) => {
			tx.update(games)
				.set({ isActive: false })
				.where(and(eq(games.userId, userId), eq(games.isActive, true)))
				.run();

			const [updated] = tx
				.update(games)
				.set({ isActive: true, updatedAt: new Date() })
				.where(eq(games.id, gameId))
				.returning()
				.all();

			return updated;
		});
	}

	/**
	 * Go somewhere else in the city. Costs TRAVEL_HOURS, and the destination
	 * must be open when you arrive, not when you leave.
	 */
	async travel(gameId: number, userId: number, locationId: string): Promise<Game | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		if (!isKnownLocation(locationId)) {
			throw new GameActionError('No such place in the city', 400);
		}
		if (locationId === game.locationId) {
			throw new GameActionError("You're already here", 400);
		}

		const arrival = addHours(game.day, game.hour, TRAVEL_HOURS);
		const destination = getLocation(locationId);
		if (!isOpenAt(destination, arrival.hour)) {
			const opens = destination.hours ? ` It opens at ${hourLabel(destination.hours.open)}.` : '';
			throw new GameActionError(
				`${destination.name} would be closed by the time you got there.${opens}`,
				409
			);
		}

		const [updated] = await db
			.update(games)
			.set({
				locationId,
				day: arrival.day,
				hour: arrival.hour,
				// Arriving somewhere public may turn up someone.
				...(await encounterService.roll(userId, locationId)),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return updated;
	}

	/** Let time pass where you are. */
	async wait(gameId: number, userId: number, hours: number): Promise<Game | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		const next = addHours(game.day, game.hour, hours);
		const [updated] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				// Whoever was here has moved on; spending time may bring someone new.
				...(await encounterService.roll(userId, game.locationId)),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return updated;
	}

	/** Sleep until the next `wakeHour` (0-23). Only at home. */
	async sleep(
		gameId: number,
		userId: number,
		wakeHour: number
	): Promise<{ game: Game; minutes: number } | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		if (game.locationId !== HOME_LOCATION_ID) {
			throw new GameActionError('You can only sleep in your apartment', 400);
		}

		if (!Number.isInteger(wakeHour) || wakeHour < 0 || wakeHour > 23) {
			throw new GameActionError('Wake-up time must be a whole hour, 0-23', 400);
		}

		// You wake on the hour, so a nap from 22:40 is 9 hours 20 minutes.
		const minutes = minutesUntilWake(game.hour, game.minute, wakeHour);
		const next = addMinutes(game.day, game.hour, game.minute, minutes);
		const [updated] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				minute: next.minute,
				...NO_ENCOUNTER,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return { game: updated, minutes };
	}

	async deleteGame(gameId: number, userId: number): Promise<boolean> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return false;
		await db.delete(games).where(eq(games.id, gameId));
		return true;
	}
}

export const gameService = new GameService();
