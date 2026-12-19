import { db } from '../db';
import { games } from '../db/schema';
import { eq } from 'drizzle-orm';
import { gameService, GameActionError, type ActionResult } from './gameService';
import { NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { lifeService } from './lifeService';
import { MINUTES_PER_HOUR } from '$lib/game/clock';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import {
	RENT_PERIOD_DAYS,
	REALTY_LOCATION_ID,
	SIGN_LEASE_HOURS,
	getHome,
	moveInCost
} from '$lib/game/homes';

/**
 * The housing ladder: renting a home at the estate agent and paying off what
 * you owe. Rent itself is taken by lifeService's catch-up each Monday.
 */
class HousingService {
	/**
	 * Sign a lease on `homeId` at the estate agent (open, you're there). Up or
	 * down the ladder; not with rent owed. Costs the deposit plus the first
	 * week (moveInCost) and SIGN_LEASE_HOURS; the next rent falls due a week
	 * from today. Your old place is simply given up.
	 */
	async moveIn(gameId: number, userId: number, homeId: string): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const home = getHome(homeId);
		if (!home) throw new GameActionError('No such home', 400);
		const agent = getLocation(REALTY_LOCATION_ID);
		if (game.locationId !== REALTY_LOCATION_ID) {
			throw new GameActionError(`Homes are rented at ${agent.name}`, 400);
		}
		if (!isOpenAt(agent, game.hour)) throw new GameActionError(`${agent.name} is closed`, 409);
		if (game.homeId === home.id) throw new GameActionError('You already live there', 400);
		if (game.rentOwed > 0) {
			throw new GameActionError(`Nobody will rent to you while you owe ${formatMoney(game.rentOwed)} in rent`, 409);
		}
		const cost = moveInCost(home);
		if (game.money < cost) {
			throw new GameActionError(`You need ${formatMoney(cost)} up front (deposit and first week)`, 409);
		}

		const spent = spendTime(game, SIGN_LEASE_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				homeId: home.id,
				money: Math.round((game.money - cost) * 100) / 100,
				rentDueDay: game.day + RENT_PERIOD_DAYS,
				missedRent: 0,
				...NO_ENCOUNTER,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'home', `Signed a lease on the ${home.name}. ${formatMoney(cost)} paid up front.`, 'good');
		memoryService.summariseEnded(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Pay off rent you owe, from anywhere (a bank transfer). Takes no time. */
	async payOwed(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (game.rentOwed <= 0) throw new GameActionError("You don't owe any rent", 400);
		if (game.money < game.rentOwed) {
			throw new GameActionError(`You need ${formatMoney(game.rentOwed)} to clear it`, 409);
		}
		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money - game.rentOwed) * 100) / 100,
				rentOwed: 0,
				missedRent: 0,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'rent', `Paid off ${formatMoney(game.rentOwed)} of rent you owed.`, 'good');
		return { game: updated };
	}
}

export const housingService = new HousingService();
