/**
 * Food delivery: any meal in the city (meals.ts) brought to your home, ordered
 * on the phone, at a premium over going out for it. One order at a time.
 * Tunables and pure helpers; the service is `deliveryService`. Shared by
 * client and server.
 *
 * `games.deliveryMealId` is what you've ordered and `deliveryDueAt` when it
 * reaches your door (absMinutes), null once it's there.
 */
import { getLocation, isOpenAt } from './city';
import { getMeal, type Meal } from './meals';

/** The app's name on the phone. */
export const DELIVERY_APP_NAME = 'Nosh';

/** The courier, whatever you order. */
export const DELIVERY_FEE = 6;

/** The app's cut, as a share of the meal's price. */
export const SERVICE_FEE_SHARE = 0.2;

/** How long an order takes to reach your door, in minutes. */
export const DELIVERY_MINUTES = { min: 25, max: 45 } as const;

export interface DeliveryQuote {
	meal: number;
	serviceFee: number;
	deliveryFee: number;
	total: number;
}

const cents = (n: number) => Math.round(n * 100) / 100;

/** What a meal costs brought to your door, line by line. */
export function deliveryQuote(meal: Meal): DeliveryQuote {
	const serviceFee = cents(meal.price * SERVICE_FEE_SHARE);
	return { meal: meal.price, serviceFee, deliveryFee: DELIVERY_FEE, total: cents(meal.price + serviceFee + DELIVERY_FEE) };
}

/** Whether the kitchen that makes a meal is taking orders at this hour. */
export function takingOrders(meal: Meal, hour: number): boolean {
	return isOpenAt(getLocation(meal.locationId), hour);
}

/** What you've ordered in, or null. `dueAt` is null once it's at your door. */
export function orderOf(game: {
	deliveryMealId: string | null;
	deliveryDueAt: number | null;
}): { meal: Meal; dueAt: number | null } | null {
	const meal = game.deliveryMealId ? getMeal(game.deliveryMealId) : null;
	return meal ? { meal, dueAt: game.deliveryDueAt } : null;
}
