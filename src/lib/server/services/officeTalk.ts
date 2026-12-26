import { db } from '../db';
import { officeLife } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { OFFICE_CAREER, OFFICE_FIRM, OFFICE_TALK_DAYS, getProject, prepared, type Project } from '$lib/game/office';
import { fillOffice } from '$lib/game/officeEvents';
import { officeRole } from './officeCast';

/**
 * The scenario's lines about you at the office: their role there, the last thing you did there
 * that people talk about, and for coworkers how the floor feels about you and
 * what you're working on. The read side only, so peopleService can import it
 * without a cycle; officeService does the rest.
 */
export async function officeTalkLines(
	game: Pick<Game, 'id' | 'day' | 'jobId'>,
	character: { id: number; name: string },
	userName: string,
	knows: { isContact: boolean; isCoworker: boolean }
): Promise<string[]> {
	if (!knows.isContact && !knows.isCoworker) return [];
	const [row] = await db.select().from(officeLife).where(eq(officeLife.gameId, game.id)).limit(1);
	if (!row) return [];
	const charName = character.name;
	const lines: string[] = [];
	const role = knows.isCoworker && game.jobId === OFFICE_CAREER ? await officeRole(game.id, character.id) : null;
	if (role) lines.push(`At ${OFFICE_FIRM}, ${charName} is ${role.scenario.replaceAll('{user}', userName).replaceAll('{char}', charName)}.`);
	if (row.lastTalk && row.lastDay !== null && game.day - row.lastDay < OFFICE_TALK_DAYS) {
		lines.push(`${charName} has heard what happened at ${userName}'s work lately: ${fillOffice(row.lastTalk, { user: userName })}`);
	}
	if (knows.isCoworker && game.jobId === OFFICE_CAREER) {
		if (row.team >= 70) lines.push(`${userName} is popular on their floor at ${OFFICE_FIRM}.`);
		else if (row.team < 15) lines.push(`${userName} isn't much liked on their floor at ${OFFICE_FIRM} at the moment.`);
		const project = row.project ? (JSON.parse(row.project) as Project) : null;
		if (project) {
			const kind = getProject(project.id);
			const how = prepared(project) >= 80 ? 'nearly ready' : prepared(project) >= 40 ? 'about halfway' : 'barely started';
			lines.push(`At work, ${userName} is on a project everybody knows about, ${kind.name.toLowerCase()} (${kind.brief}) It's ${how}.`);
		}
	}
	return lines;
}
