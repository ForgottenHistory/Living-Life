import { db } from '../db';
import { games } from '../db/schema';
import { eq, and, desc } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { DEFAULT_START_HOUR, DEFAULT_STARTING_MONEY } from '$lib/game/clock';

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
					isActive: true,
					day: 1,
					hour: DEFAULT_START_HOUR,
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

	async deleteGame(gameId: number, userId: number): Promise<boolean> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return false;
		await db.delete(games).where(eq(games.id, gameId));
		return true;
	}
}

export const gameService = new GameService();
