/**
 * Home life: a roommate who splits the rent and is often home, and house
 * parties for homes with room to host. Tunables and pure helpers; the
 * services are `homeLifeService` (and `roommateService` for the encounter
 * roll). Shared by client and server.
 */
import { phaseAt } from './clock';
import { getHome, perksOf } from './homes';

// ── Roommate ──

/** The lowest rung with a spare room (sofa bed): the One-Bedroom Flat. The studio has none. */
export const ROOMMATE_MIN_TIER = 2;

/** The share of the weekly rent a roommate pays. */
export const ROOMMATE_RENT_SHARE = 0.4;

/** How close you have to be before they'll move in: Friend (people.ts' levels). */
export const ROOMMATE_MIN_RELATIONSHIP = 25;

/** Chance they're your encounter when you arrive or spend time at home. */
export const ROOMMATE_HOME_CHANCE = 0.5;

/** Relationship lost when you ask them to move out. */
export const ROOMMATE_MOVE_OUT_POINTS = -10;

/** Whether a home has room for a roommate. */
export function hasSpareRoom(homeId: string | null | undefined): boolean {
	return (getHome(homeId)?.tier ?? 0) >= ROOMMATE_MIN_TIER;
}

/** What the roommate pays of this week's rent. */
export function roommateShare(weeklyRent: number): number {
	return Math.round(weeklyRent * ROOMMATE_RENT_SHARE * 100) / 100;
}

// ── House parties ──

/** How long a party takes. */
export const PARTY_HOURS = 4;

/** Drinks and food: a base, and so much per guest. */
export const PARTY_COST_BASE = 60;
export const PARTY_COST_PER_GUEST = 40;

/** Relationship points each guest gets; a home with the `party` perk is better at it. */
export const PARTY_POINTS = 10;
export const PARTY_PERK_FACTOR = 1.5;

/** Chance one guest stays behind as your encounter afterwards. */
export const PARTY_STAY_CHANCE = 0.5;

/** How long after a party the guest who stayed still counts as "still here after the party" in the scenario. */
export const PARTY_AFTERGLOW_MINUTES = 180;

/** How long a party you went to stays in a guest's scenario. */
export const PARTY_REMEMBER_DAYS = 7;

/** Phases a party can start in. */
export const PARTY_PHASES: readonly string[] = ['evening', 'night'];

export function canHost(homeId: string | null | undefined): boolean {
	const perks = perksOf(homeId);
	return perks.host || perks.party;
}

export function partyCost(guests: number): number {
	return PARTY_COST_BASE + PARTY_COST_PER_GUEST * guests;
}

export function partyPoints(homeId: string | null | undefined): number {
	return Math.round(PARTY_POINTS * (perksOf(homeId).party ? PARTY_PERK_FACTOR : 1) * 100) / 100;
}

export function partyTime(hour: number): boolean {
	return PARTY_PHASES.includes(phaseAt(hour).id);
}
