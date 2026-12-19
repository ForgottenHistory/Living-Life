/**
 * What the people you meet can tell about you: where you live, what you do,
 * how you've grown. One short line per thing, for the encounter and text
 * scenarios (`sceneService.buildScenario`, `textService.buildScenario`), so
 * the life you're building changes how characters react to you.
 *
 * A system that makes you visibly different (a job rank, an outfit, a
 * reputation) adds its line here. Pure: reads only the game row.
 */
import type { Game } from '$lib/server/db/schema';
import { getHome } from './homes';
import { getJob } from './jobs';
import { SKILLS, skillLevels, levelWord } from './skills';

/** Lines about `userName` worth a character knowing, as of now. */
export function profileLines(game: Game, userName: string): string[] {
	const lines: string[] = [];

	const home = getHome(game.homeId);
	lines.push(home ? `${userName} lives in a ${home.name.toLowerCase()}.` : `${userName} is homeless at the moment, sleeping rough in the park.`);

	const job = getJob(game.jobId);
	lines.push(job ? `${userName} works as a ${job.title.toLowerCase()}.` : `${userName} is out of work.`);

	// Only what shows: skills at a decent level or better
	const levels = skillLevels(game.skills);
	const notable = SKILLS.filter((s) => levels[s.id] >= 3).map((s) => `${levelWord(levels[s.id])} at ${s.label.toLowerCase()}`);
	if (notable.length > 0) lines.push(`${userName} is ${notable.join(', ')}.`);

	// ── careers ──
	// (end careers)

	// ── skills ──
	// (end skills)

	// ── people ──
	// (end people)

	// ── city life ──
	// (end city life)

	// ── money ──
	// A reputation at the casino, once the tally is big enough to be talked about
	const CASINO_REPUTATION = 2000;
	if (game.casinoNet >= CASINO_REPUTATION) {
		lines.push(`${userName} has had a lucky streak at the Gilded Ace casino, and it shows.`);
	} else if (game.casinoNet <= -CASINO_REPUTATION) {
		lines.push(`${userName} has been losing a lot of money at the Gilded Ace casino lately.`);
	}
	// (end money)


	return lines;
}

/** The profile as one block for a scenario, or '' when there's nothing. */
export function profileBlock(game: Game, userName: string): string {
	const lines = profileLines(game, userName);
	return lines.length > 0 ? `About ${userName}: ${lines.join(' ')}` : '';
}
