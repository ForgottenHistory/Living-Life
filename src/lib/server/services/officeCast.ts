import { db } from '../db';
import { characters, officeLife } from '../db/schema';
import { eq, inArray, sql } from 'drizzle-orm';
import { STAFF, getStaff, pronounOf, shortName, type OfficePerson, type Staff, type StaffId } from '$lib/game/office';

/** Someone at the office: a library character, or the name in STAFF when nobody's been found for the role. */
export interface CastMember extends OfficePerson {
	characterId: number | null;
	image: string | null;
}

export type FullCast = Record<StaffId, CastMember>;

/** The character id each role has been given in this life. */
export async function officeStaffIds(gameId: number): Promise<Partial<Record<StaffId, number>>> {
	const [row] = await db.select({ staff: officeLife.staff }).from(officeLife).where(eq(officeLife.gameId, gameId)).limit(1);
	return row?.staff ? JSON.parse(row.staff) : {};
}

/** The role a character has at your office, if any. */
export async function officeRole(gameId: number, characterId: number): Promise<Staff | null> {
	const entry = Object.entries(await officeStaffIds(gameId)).find(([, id]) => id === characterId);
	return entry ? getStaff(entry[0]) : null;
}

/**
 * Who's who at your office. The read side only, so peopleService and
 * encounterService can import it without a cycle; officeService does the
 * casting.
 */
export async function officeCast(gameId: number): Promise<FullCast> {
	const ids = await officeStaffIds(gameId);
	const wanted = Object.values(ids);
	const rows =
		wanted.length > 0
			? await db
					.select({ id: characters.id, name: characters.name, description: characters.description, image: sql<string | null>`coalesce(nullif(${characters.thumbnailData}, ''), ${characters.imageData})` })
					.from(characters)
					.where(inArray(characters.id, wanted))
			: [];
	return Object.fromEntries(
		STAFF.map((s): [StaffId, CastMember] => {
			const c = rows.find((r) => r.id === ids[s.id]);
			return [
				s.id,
				c
					? { characterId: c.id, name: c.name.trim(), short: shortName(c.name), they: pronounOf(c.description ?? ''), image: c.image }
					: { characterId: null, name: s.name, short: s.short, they: s.they, image: null }
			];
		})
	) as FullCast;
}
