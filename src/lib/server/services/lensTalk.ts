import { db } from '../db';
import { socialComments, socialFollows, socialPosts } from '../db/schema';
import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { SOCIAL_APP_NAME } from '$lib/game/apps';
import { getLocation } from '$lib/game/city';
import { absMinutes } from '$lib/game/jobs';
import { LENS_TALK_DAYS } from '$lib/game/lens';

/**
 * The scenario's lines on your Lens posts from the last LENS_TALK_DAYS: all of
 * them for a contact or someone following you, only those they commented on for
 * anyone else, with what they wrote and what you answered. The read side only,
 * so peopleService can import it without a cycle; socialService does the rest.
 */
export async function lensTalkLines(
	game: Pick<Game, 'id' | 'day' | 'hour' | 'minute'>,
	character: { id: number; name: string },
	userName: string,
	{ isContact, met }: { isContact: boolean; met: boolean }
): Promise<string[]> {
	const now = absMinutes(game.day, game.hour, game.minute);
	// Reactions are stamped when they get round to it, which can be later
	const arrived = (at: { day: number; hour: number; minute: number }) => absMinutes(at.day, at.hour, at.minute) <= now;

	const posts = await db
		.select()
		.from(socialPosts)
		.where(and(eq(socialPosts.gameId, game.id), isNull(socialPosts.characterId), gt(socialPosts.day, game.day - LENS_TALK_DAYS)))
		.orderBy(asc(socialPosts.id));
	if (posts.length === 0) return [];

	const [follow] = await db
		.select()
		.from(socialFollows)
		.where(and(eq(socialFollows.gameId, game.id), eq(socialFollows.characterId, character.id)))
		.limit(1);
	const follows =
		!!follow?.followsYou &&
		(follow.followedDay === null || arrived({ day: follow.followedDay, hour: follow.followedHour ?? 0, minute: follow.followedMinute ?? 0 }));

	const comments = (
		await db
			.select()
			.from(socialComments)
			.where(and(inArray(socialComments.postId, posts.map((p) => p.id)), eq(socialComments.pending, false)))
			.orderBy(asc(socialComments.id))
	).filter(arrived);

	const seen = posts.flatMap((post) => {
		const under = comments.filter((c) => c.postId === post.id);
		const first = under.findIndex((c) => c.characterId === character.id);
		if (first < 0 && !isContact && !follows) return [];
		// Between the two of them, from their first comment on
		const between = first < 0 ? [] : under.slice(first).filter((c) => c.characterId === character.id || c.characterId === null);
		const said = between.map((c) => `${c.characterId === null ? userName : character.name} commented: "${c.content}"`);
		const ago = game.day - post.day;
		const when = ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : `${ago} days ago`;
		return [`- ${when}, from ${getLocation(post.locationId).name}: "${post.content}"${said.length > 0 ? ` Under it, ${said.join(' ')}` : ''}`];
	});
	if (seen.length === 0) return [];

	const how =
		isContact || follows
			? `${character.name} follows ${userName} on ${SOCIAL_APP_NAME}, a social app, and has seen what ${userName} posted lately`
			: `${character.name} came across ${userName}'s account on ${SOCIAL_APP_NAME}, a social app, and commented there`;
	const stranger =
		isContact || met
			? ''
			: ` That's all they know of ${userName}, whom they've never met: ${character.name} may recognise them from it (and then knows their name), or not.`;
	return [`${how} (comes up when it fits, not in every conversation).${stranger}`, ...seen];
}
