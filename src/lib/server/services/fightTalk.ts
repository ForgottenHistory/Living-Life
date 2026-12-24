import { db } from '../db';
import { fighters } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { getLocation } from '$lib/game/city';
import { absMinutes } from '$lib/game/jobs';
import { FIGHT_CLUB_ID, FIGHT_TALK_DAYS, bruisesNow, isChampion, rankLabel } from '$lib/game/fightclub';

/**
 * The scenario's lines about your fighting: bruises that show, and for people
 * in your phone your latest fight and where you stand on the ladder. The read
 * side only, so peopleService can import it without a cycle; fightService
 * does the rest.
 */
export async function fightTalkLines(
	game: Pick<Game, 'id' | 'day' | 'hour' | 'minute'>,
	charName: string,
	userName: string,
	knowsYou: boolean
): Promise<string[]> {
	const [row] = await db.select().from(fighters).where(eq(fighters.gameId, game.id)).limit(1);
	if (!row) return [];
	const lines: string[] = [];
	const bruises = bruisesNow(row, absMinutes(game.day, game.hour, game.minute));
	if (bruises >= 50) lines.push(`${userName} is badly bruised at the moment: a black eye, a split lip, moving carefully.`);
	else if (bruises >= 15) lines.push(`${userName} has a fading black eye and scraped knuckles.`);
	if (knowsYou) {
		const club = getLocation(FIGHT_CLUB_ID).name;
		if (row.lastTalk && row.lastDay !== null && game.day - row.lastDay < FIGHT_TALK_DAYS) {
			lines.push(`${charName} has heard about ${userName}'s last fight: ${row.lastTalk.replace(/\{user\}/g, () => userName)}`);
		}
		if (row.rung > 0) {
			lines.push(
				isChampion(row.rung)
					? `${charName} knows ${userName} is the champion of ${club}, the underground fight club.`
					: `${charName} knows ${userName} fights at ${club}, the underground fight club, and is ranked ${rankLabel(row.rung)} there.`
			);
		}
	}
	return lines;
}
