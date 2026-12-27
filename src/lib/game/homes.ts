/**
 * Homes: the housing ladder, from the studio every life starts in up to the
 * penthouse. Prebuilt like the city: each home is a location in city.ts
 * (`kind: 'home'`, not public) with an entry here for its rent and what it
 * lets you do. Shared by client and server.
 *
 * `games.homeId` stores one of these ids; null means you have no home (you
 * were evicted). Renting happens at the estate agent (`REALTY_LOCATION_ID`).
 *
 * Rent is weekly and taken automatically each Monday (`lifeService` catches
 * up on every action): `games.rentDueDay` is the day the next week is due.
 * Unpaid rent becomes `rentOwed`; `EVICTION_AFTER` missed weeks in a row and
 * you're out.
 */

import { getLocation } from './city';

export interface HomePerks {
	/** A kitchen: you can cook at home. */
	kitchen: boolean;
	/** Room to have someone over properly. */
	host: boolean;
	/** A home gym: train fitness and strength without going out. */
	gym: boolean;
	/** A study: train logic and creativity at home. */
	study: boolean;
	/** Big enough to throw a party. */
	party: boolean;
}

export interface Home {
	/** A location id in city.ts. */
	id: string;
	/** Rung on the ladder, 1 = the studio. */
	tier: number;
	name: string;
	/** Short line for the estate agent's listing. */
	pitch: string;
	weeklyRent: number;
	/** How fast sleep clears fatigue here (1 = the studio's fold-out bed). */
	sleepQuality: number;
	perks: HomePerks;
}

export const REALTY_LOCATION_ID = 'realty';

/** Missed rent weeks in a row that get you evicted. */
export const EVICTION_AFTER = 2;

/** Rent is due every this many days, from day 1. */
export const RENT_PERIOD_DAYS = 7;

/** The first week is paid with the studio: the first rent falls due a week in. */
export const FIRST_RENT_DAY = 1 + RENT_PERIOD_DAYS;

/** Moving in costs a deposit of this many weeks' rent, plus the first week. */
export const DEPOSIT_WEEKS = 1;

/** Hours it takes to sign a lease at the estate agent. */
export const SIGN_LEASE_HOURS = 1;

/** Where you sleep without a home: a park bench. Rough. */
export const ROUGH_SLEEP_LOCATION_ID = 'park';
export const ROUGH_SLEEP_QUALITY = 0.5;

const NO_PERKS: HomePerks = { kitchen: false, host: false, gym: false, study: false, party: false };

export const HOMES: readonly Home[] = [
	{
		id: 'apartment',
		tier: 1,
		name: 'Studio',
		pitch: 'Where you started. Fold-out bed, kitchenette with one ring that works.',
		weeklyRent: 250,
		sleepQuality: 1,
		perks: NO_PERKS
	},
	{
		id: 'home-onebed',
		tier: 2,
		name: 'One-Bedroom Flat',
		pitch: 'A real bedroom and a kitchen you can actually cook in.',
		weeklyRent: 450,
		sleepQuality: 1.1,
		perks: { ...NO_PERKS, kitchen: true }
	},
	{
		id: 'home-loft',
		tier: 3,
		name: 'Riverside Loft',
		pitch: 'Exposed brick, big windows over the river, room to have people over.',
		weeklyRent: 900,
		sleepQuality: 1.2,
		perks: { ...NO_PERKS, kitchen: true, host: true }
	},
	{
		id: 'home-townhouse',
		tier: 4,
		name: 'Townhouse',
		pitch: 'Three floors on a quiet street, with a home gym and a study.',
		weeklyRent: 1600,
		sleepQuality: 1.25,
		perks: { kitchen: true, host: true, gym: true, study: true, party: false }
	},
	{
		id: 'home-penthouse',
		tier: 5,
		name: 'Skyline Penthouse',
		pitch: 'The top floor. The whole city through the glass, a rooftop terrace, and parties to match.',
		weeklyRent: 3000,
		sleepQuality: 1.35,
		perks: { kitchen: true, host: true, gym: true, study: true, party: true }
	}
];

export function getHome(id: string | null | undefined): Home | null {
	if (!id) return null;
	return HOMES.find((h) => h.id === id) ?? null;
}

export function isHomeId(id: string): boolean {
	return HOMES.some((h) => h.id === id);
}

/** What moving into a home costs up front: deposit plus the first week. */
export function moveInCost(home: Home): number {
	return home.weeklyRent * (DEPOSIT_WEEKS + 1);
}

/** The perks you have where you live, all off without a home. */
export function perksOf(homeId: string | null | undefined): HomePerks {
	return getHome(homeId)?.perks ?? NO_PERKS;
}

/** Where you sleep: your home, or the park bench without one. */
export function sleepPlaceId(homeId: string | null | undefined): string {
	return getHome(homeId)?.id ?? ROUGH_SLEEP_LOCATION_ID;
}

/** Whether you can sleep at `locationId`: where you live (or sleep rough), or a room with a bed (bedQuality). */
export function canSleepAt(locationId: string, homeId: string | null | undefined): boolean {
	return locationId === sleepPlaceId(homeId) || getLocation(locationId).bedQuality !== undefined;
}

/** Whether you can spend the night with someone at `locationId`: your home (not the bench) or a room with a bed. */
export function canSleepTogetherAt(locationId: string, homeId: string | null | undefined): boolean {
	return getHome(homeId)?.id === locationId || getLocation(locationId).bedQuality !== undefined;
}

/** How well you sleep at `locationId`: the bed there, else as at home. */
export function sleepQualityAt(locationId: string, homeId: string | null | undefined): number {
	return getLocation(locationId).bedQuality ?? sleepQualityOf(homeId);
}

export function sleepQualityOf(homeId: string | null | undefined): number {
	return getHome(homeId)?.sleepQuality ?? ROUGH_SLEEP_QUALITY;
}
