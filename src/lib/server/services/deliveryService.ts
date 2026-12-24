import { db } from '../db';
import { games } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { addMinutes } from '$lib/game/clock';
import { getLocation } from '$lib/game/city';
import { DELIVERY_MINUTES, deliveryQuote, orderOf, takingOrders } from '$lib/game/delivery';
import { getHome } from '$lib/game/homes';
import { absMinutes } from '$lib/game/jobs';
import { MEAL_MINUTES, getMeal } from '$lib/game/meals';
import { formatMoney } from '$lib/game/money';
import { spendTime, type TimeSpent } from '$lib/game/needs';

/**
 * Food delivery (delivery.ts): order a meal to your home from the phone, wait
 * for it, eat it there. The catch-up brings it to the door when it's due,
 * whether you're in or not; it waits for you.
 */
class DeliveryService {
	/** Order a meal to your home, from anywhere, while its kitchen is open. Paid now; takes no time. */
	async order(gameId: number, userId: number, mealId: string): Promise<{ game: Game } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const meal = getMeal(mealId);
		if (!meal) throw new GameActionError('No such meal', 400);
		if (!getHome(game.homeId)) throw new GameActionError("You've no home to deliver to", 409);
		if (orderOf(game)) throw new GameActionError("You've already got an order", 409);
		if (!takingOrders(meal, game.hour)) {
			throw new GameActionError(`${getLocation(meal.locationId).name} is closed`, 409);
		}
		const { total } = deliveryQuote(meal);
		if (game.money < total) throw new GameActionError(`You can't afford that (${formatMoney(total)})`, 409);

		const { min, max } = DELIVERY_MINUTES;
		const minutes = min + Math.floor(Math.random() * (max - min + 1));
		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money - total) * 100) / 100,
				deliveryMealId: meal.id,
				deliveryDueAt: absMinutes(game.day, game.hour, game.minute) + minutes,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated };
	}

	/** Wait at home until your order's at the door. */
	async wait(gameId: number, userId: number): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const order = orderOf(game);
		if (!order) throw new GameActionError("You haven't ordered anything", 409);
		this.assertHome(game);
		if (order.dueAt === null) throw new GameActionError("It's already here", 409);

		const minutes = Math.max(0, order.dueAt - absMinutes(game.day, game.hour, game.minute));
		return this.finish(game, userId, spendTime(game, minutes), {});
	}

	/** Eat what was delivered, at home. Takes MEAL_MINUTES, like any meal. */
	async eat(gameId: number, userId: number): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;

		const order = orderOf(game);
		if (!order) throw new GameActionError("You haven't ordered anything", 409);
		this.assertHome(game);
		if (order.dueAt !== null && order.dueAt > absMinutes(game.day, game.hour, game.minute)) {
			throw new GameActionError("It isn't here yet", 409);
		}

		return this.finish(game, userId, spendTime(game, MEAL_MINUTES, 'eating'), { deliveryMealId: null, deliveryDueAt: null });
	}

	private assertHome(game: Game): void {
		const home = getHome(game.homeId);
		if (!home || game.locationId !== home.id) throw new GameActionError('You need to be home for that', 400);
	}

	/** The shared end of a clock-moving action, as trainingService's. */
	private async finish(game: Game, userId: number, spent: TimeSpent, set: Partial<Game>): Promise<ActionResult> {
		const [updated] = await db
			.update(games)
			.set({
				...set,
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}
}

export const deliveryService = new DeliveryService();

// An order that's due by now is at the door: a feed line, stamped when it came
registerCatchUp('delivery', async (game) => {
	const order = orderOf(game);
	if (!order || order.dueAt === null || order.dueAt > absMinutes(game.day, game.hour, game.minute)) return;
	await lifeService.log(
		game,
		'food',
		`Your food arrived: ${order.meal.name.toLowerCase()} from ${getLocation(order.meal.locationId).name}. It's at your door.`,
		'good',
		addMinutes(1, 0, 0, order.dueAt)
	);
	return { deliveryDueAt: null };
});
