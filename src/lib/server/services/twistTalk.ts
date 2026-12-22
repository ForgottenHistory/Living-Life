import { db } from '../db';
import { twists } from '../db/schema';
import { and, eq, gt, isNotNull } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { TWIST_TALK_DAYS, fillTwist } from '$lib/game/twists';

/**
 * The scenario's lines on what a contact has heard about you: plot twists from
 * the last TWIST_TALK_DAYS that people talk about. The read side only, so
 * peopleService can import it without a cycle; twistService does the rest.
 */
export async function twistTalkLines(game: Pick<Game, 'id' | 'day'>, charName: string, userName: string): Promise<string[]> {
	const rows = await db
		.select({ talk: twists.talk })
		.from(twists)
		.where(and(eq(twists.gameId, game.id), isNotNull(twists.talk), gt(twists.talkDay, game.day - TWIST_TALK_DAYS)));
	return rows.map((r) => `${charName} has heard the latest about ${userName}: ${fillTwist(r.talk!, { user: userName })}`);
}
