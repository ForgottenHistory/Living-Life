/**
 * Getting around: on foot and by transit it's an hour anywhere
 * (`TRAVEL_HOURS`); your own wheels make it quicker. Vehicles are bought at
 * the shop (`VEHICLE_SHOP_ID`); one at a time, the old one traded in. A car
 * costs money every week to run (cityLifeService's catch-up). A transit
 * strike (news.ts) adds time unless you have your own wheels.
 *
 * `travelMinutes(game)` is how long a trip takes **for you, now**: travelling
 * alone and going somewhere together both use it. Judged on arrival: the
 * destination must be open at the hour you'd get there. Shared by client and
 * server.
 */
import { MINUTES_PER_HOUR } from './clock';
import { TRAVEL_HOURS } from './city';
import { newsEffect } from './news';

export const VEHICLE_SHOP_ID = 'wheels';

export interface Vehicle {
	id: string;
	name: string;
	pitch: string;
	price: number;
	/** Minutes to get anywhere in the city. */
	travelMinutes: number;
	/** Running costs (insurance, fuel, parking) each week, 0 for none. */
	weeklyCost: number;
}

export const VEHICLES: readonly Vehicle[] = [
	{
		id: 'bike',
		name: 'Bicycle',
		pitch: 'A second-hand steel-framed bike with a basket. No more waiting at bus stops.',
		price: 250,
		travelMinutes: 40,
		weeklyCost: 0
	},
	{
		id: 'scooter',
		name: 'Moped',
		pitch: 'A zippy little 50cc moped, helmet included. Weaves through traffic.',
		price: 1400,
		travelMinutes: 30,
		weeklyCost: 0
	},
	{
		id: 'car',
		name: 'Car',
		pitch: 'A tidy used hatchback. Door to door in minutes, but insurance, fuel and parking add up.',
		price: 9000,
		travelMinutes: 20,
		weeklyCost: 75
	}
];

/** What a vehicle fetches when traded in for another, as a share of its price. */
export const TRADE_IN_SHARE = 0.5;

/** Extra minutes a transit strike adds for anyone without their own wheels. */
export const STRIKE_EXTRA_MINUTES = 60;

/** Hours it takes to buy a vehicle (paperwork, a test ride). */
export const BUY_VEHICLE_HOURS = 1;

/** Days between a car's running costs. */
export const VEHICLE_COST_PERIOD_DAYS = 7;

export function getVehicle(id: string | null | undefined): Vehicle | null {
	return VEHICLES.find((v) => v.id === id) ?? null;
}

export function tradeInValue(vehicle: Vehicle | null): number {
	return vehicle ? Math.round(vehicle.price * TRADE_IN_SHARE * 100) / 100 : 0;
}

/** Minutes a trip takes for this life right now: your wheels, or transit (slower in a strike). */
export function travelMinutes(game: { id: number; day: number; vehicleId?: string | null }): number {
	const vehicle = getVehicle(game.vehicleId);
	if (vehicle) return vehicle.travelMinutes;
	const base = TRAVEL_HOURS * MINUTES_PER_HOUR;
	return newsEffect(game.id, game.day) === 'strike' ? base + STRIKE_EXTRA_MINUTES : base;
}
