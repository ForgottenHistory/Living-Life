import { db } from '../db';
import { businessStaff, businesses } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import { getLocation, isOpenAt } from '$lib/game/city';

/**
 * The bits of owning a business that the people layer reads (who works at
 * your place, for the encounter roll and the scenario). Kept apart from
 * businessService, which imports the encounter and game services, so
 * peopleService can import this without a cycle.
 */

/** Chance your staff member is the one you run into at your own place while it's open. */
export const STAFF_ENCOUNTER_CHANCE = 0.35;

/** Your staff working at `locationId` right now (it's yours and open), as character ids. */
export async function staffOnDuty(gameId: number, locationId: string, hour: number): Promise<number[]> {
	if (!isOpenAt(getLocation(locationId), hour)) return [];
	const rows = await db
		.select({ characterId: businessStaff.characterId })
		.from(businessStaff)
		.innerJoin(businesses, and(eq(businesses.gameId, businessStaff.gameId), eq(businesses.businessId, businessStaff.businessId)))
		.where(and(eq(businessStaff.gameId, gameId), eq(businessStaff.businessId, locationId)));
	return rows.map((r) => r.characterId);
}

/** "Mara works for Albin at The Low Light, which Albin owns.", or null if they don't. */
export async function staffLine(gameId: number, characterId: number, char: string, userName: string): Promise<string | null> {
	const [row] = await db
		.select()
		.from(businessStaff)
		.where(and(eq(businessStaff.gameId, gameId), eq(businessStaff.characterId, characterId)))
		.limit(1);
	if (!row) return null;
	return `${char} works for ${userName} at ${getLocation(row.businessId).name}, which ${userName} owns: ${userName} is ${char}'s boss.`;
}
