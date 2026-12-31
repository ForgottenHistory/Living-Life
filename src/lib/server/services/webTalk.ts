import { db } from '../db';
import { webPosts } from '../db/schema';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { WEB_TALK_DAYS } from '$lib/game/web';
import { MINUTES_PER_DAY } from '$lib/game/clock';
import { absMinutes } from '$lib/game/jobs';
import { getBoard } from '../web/boards';

/**
 * The scenario's lines on what a character has put on the web in the last
 * WEB_TALK_DAYS, and what you wrote to them there. The read side only, so
 * peopleService can import it without a cycle; webService does the rest.
 */
export async function webTalkLines(game: Pick<Game, 'id' | 'day' | 'hour' | 'minute'>, character: { id: number; name: string }, userName: string): Promise<string[]> {
	const char = character.name;
	const since = absMinutes(game.day, game.hour, game.minute) - WEB_TALK_DAYS * MINUTES_PER_DAY;
	const recent = and(eq(webPosts.gameId, game.id), eq(webPosts.pending, false), gt(webPosts.at, since));
	const theirs = await db.select().from(webPosts).where(and(recent, eq(webPosts.characterId, character.id))).orderBy(asc(webPosts.id));
	const lines: string[] = [];
	for (const post of theirs) {
		const board = getBoard(post.board);
		// What they answered to you is told with what you wrote, below
		if (!board || post.parent !== null) continue;
		if (board.id === 'missed') {
			if (post.aboutYou && post.answer === null) lines.push(`${char} once noticed ${userName} in the city without speaking to them, and wrote about it anonymously on Missed Connections, a website: "${post.content}" ${char} doesn't know whether ${userName} ever saw it.`);
		} else if (board.anonymous) {
			lines.push(`Lately ${char} confessed something anonymously on a website, all true: "${post.content}" ${char} would be mortified if anyone worked out it was them, and doesn't bring it up.`);
		} else {
			lines.push(`Lately ${char} wrote on ${board.id === 'forkful' ? 'Forkful, a review site' : 'The Stoop, a neighbourhood forum'}: "${post.content}"`);
		}
	}

	// Under their posts and in their guestbook, and what they answered
	const guest = `guest:${character.id}`;
	const answered = theirs.flatMap((p) => (p.parent !== null && /^\d+$/.test(p.parent) ? [Number(p.parent)] : []));
	const yours = await db
		.select()
		.from(webPosts)
		.where(and(recent, isNull(webPosts.characterId)))
		.orderBy(asc(webPosts.id));
	const own = new Set(theirs.map((p) => String(p.id)));
	for (const post of yours) {
		if (post.board !== guest && !answered.includes(post.id) && !(post.parent && own.has(post.parent))) continue;
		if (getBoard(post.board)?.anonymous) continue;
		const answer = theirs.find((p) => p.parent === String(post.id));
		lines.push(
			`${post.board === guest ? `${userName} signed the guestbook on ${char}'s homepage` : `${userName} wrote to ${char} on a website`}: "${post.content}"` +
				(answer ? ` ${char} answered: "${answer.content}"` : '')
		);
	}
	return lines;
}
