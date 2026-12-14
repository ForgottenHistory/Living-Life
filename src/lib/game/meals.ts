/**
 * Meals. Prebuilt like jobs: each belongs to a location, and you eat it there
 * while the place is open. There's no food at home, so hunger sends you out.
 * Shared by client and server.
 */

export interface Meal {
	id: string;
	/** Where it's served — a location id from city.ts. */
	locationId: string;
	name: string;
	price: number;
}

/** How long a meal takes. Enough to empty hunger at `RELIEF.hunger`. */
export const MEAL_MINUTES = 30;

export const MEALS: readonly Meal[] = [
	{ id: 'cafe-lunch', locationId: 'cafe', name: 'Sandwich and coffee', price: 9 },
	{ id: 'bar-food', locationId: 'bar', name: 'Burger and fries', price: 15 },
	{ id: 'ramen-bowl', locationId: 'ramen', name: 'Bowl of ramen', price: 12 }
];

export function getMeal(id: string): Meal | null {
	return MEALS.find((m) => m.id === id) ?? null;
}

export function mealsAt(locationId: string): Meal[] {
	return MEALS.filter((m) => m.locationId === locationId);
}
