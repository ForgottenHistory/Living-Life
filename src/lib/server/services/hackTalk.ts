import { db } from '../db';
import { hackFiles, hackTargets } from '../db/schema';
import { and, asc, eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { HACK_TALK_DAYS } from '$lib/game/hacking';

/** Everyone in a life who knows it was you who hacked them. */
export async function knowsYouHacked(gameId: number): Promise<Set<number>> {
	const rows = await db
		.select({ id: hackTargets.characterId })
		.from(hackTargets)
		.where(and(eq(hackTargets.gameId, gameId), eq(hackTargets.knowsYou, true)));
	return new Set(rows.flatMap((r) => (r.id === null ? [] : [r.id])));
}

/** How someone who knows it was you behaves toward you on Lens, for the writer. */
export const hackGrudgeLine = (charName: string, userName: string) =>
	`${charName} found out that ${userName} hacked them and went through their private things, and feels betrayed. ${charName} is cold or angry with ${userName}, and may bring it up in front of everyone. Nothing friendly.`;

/**
 * The scenario's lines on being hacked: the secrets you've read (so they're
 * true when you bring one up), what got out, that somebody has been in their
 * accounts, or that they know it was you. The read side only, so peopleService
 * can import it without a cycle; hackService does the rest.
 */
export async function hackTalkLines(game: Pick<Game, 'id' | 'day'>, character: { id: number; name: string }, userName: string): Promise<string[]> {
	const char = character.name;
	const lines: string[] = [];
	const [target] = await db
		.select()
		.from(hackTargets)
		.where(and(eq(hackTargets.gameId, game.id), eq(hackTargets.characterId, character.id)))
		.limit(1);
	const files = await db
		.select({ secret: hackFiles.secret, state: hackFiles.state, stateDay: hackFiles.stateDay })
		.from(hackFiles)
		.where(and(eq(hackFiles.gameId, game.id), eq(hackFiles.characterId, character.id), eq(hackFiles.kind, 'secret'), eq(hackFiles.pending, false)))
		.orderBy(asc(hackFiles.id));
	const hidden = files.filter((f) => f.state !== 'leaked');
	if (hidden.length > 0) {
		lines.push(
			`Things ${char} keeps to themselves, all true: ${hidden.map((f) => f.secret).join(' ')} ` +
				(target?.knowsYou
					? `${char} knows ${userName} has read about them, and can't bear it.`
					: `${char} never brings these up and has no idea ${userName} could know. If ${userName} mentions or hints at one, it hits hard: ${char} is shaken and wants to know how they know.`)
		);
	}
	const recent = (day: number | null) => day !== null && game.day - day < HACK_TALK_DAYS;
	for (const f of files) {
		if (f.state === 'leaked' && recent(f.stateDay)) lines.push(`Someone anonymous put ${char}'s secret online, and people have read it: ${f.secret} ${char} doesn't know who did it.`);
		else if (f.state === 'leaked') lines.push(`It's no secret anymore, since someone put it online: ${f.secret}`);
		else if (f.state === 'paid' && recent(f.stateDay)) lines.push(`Someone anonymous made ${char} pay to keep that quiet. ${char} is on edge and has told nobody.`);
		else if (f.state === 'refused' && recent(f.stateDay)) lines.push(`Someone anonymous tried to blackmail ${char}, who went to the police instead of paying.`);
	}

	if (target?.knowsYou) {
		lines.push(`${char} found out that ${userName} hacked them and went through their private things${target.lost > 0 ? ` and took $${Math.round(target.lost)}` : ''}. ${char} feels betrayed and doesn't trust ${userName}.`);
	} else if (target && recent(target.noticedDay)) {
		lines.push(`Someone got into ${char}'s accounts lately${target.lost > 0 ? ` and $${Math.round(target.lost)} is gone` : ''}. ${char} is rattled and has no idea who it was.`);
	}
	return lines;
}
