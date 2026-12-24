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
import { jobFor } from './jobs';
import { SKILLS, skillLevels, levelWord, type SkillId } from './skills';
import { getOutfit } from './wardrobe';
import { getVehicle } from './transport';
import { businessName, parseOwned } from './business';
import { HEAT_WATCHED, notorietyTier, standingTier } from './underworld';
import { influencerTier, SOCIAL_APP_NAME } from './apps';

/** Lines about `userName` worth a character knowing, as of now. */
export function profileLines(game: Game, userName: string): string[] {
	const lines: string[] = [];

	const home = getHome(game.homeId);
	lines.push(home ? `${userName} lives in a ${home.name.toLowerCase()}.` : `${userName} is homeless at the moment, sleeping rough in the park.`);

	const job = jobFor(game);
	lines.push(job ? `${userName} works as a ${job.title.toLowerCase()}.` : `${userName} is out of work.`);

	// Only what shows: skills at a decent level or better (nobody can see hacking on you)
	const HIDDEN: readonly SkillId[] = ['strength', 'fighting', 'hacking'];
	const levels = skillLevels(game.skills);
	const notable = SKILLS.filter((s) => !HIDDEN.includes(s.id) && levels[s.id] >= 3).map((s) => `${levelWord(levels[s.id])} at ${s.label.toLowerCase()}`);
	if (notable.length > 0) lines.push(`${userName} is ${notable.join(', ')}.`);
	// Strength and fighting show on the body, not as something you're "good at"
	if (levels.strength >= 3) lines.push(`${userName} is visibly ${levels.strength >= 7 ? 'very strong, built like a fighter' : 'strong'}.`);
	if (levels.fighting >= 3) lines.push(`${userName} moves like someone who knows how to fight.`);

	// How it's going at work shows (a title earned, or a job hanging by a thread)
	if (job && job.rank > 0) lines.push(`${userName} has worked their way up to ${job.title.toLowerCase()} and is ${careerStanding(game.jobPerformance)} at work.`);
	else if (job && (game.jobPerformance < 50 || game.jobPerformance >= 70)) lines.push(`${userName} is ${careerStanding(game.jobPerformance)} at work.`);

	lines.push(`${userName} is dressed in ${getOutfit(game.outfitId).looks}.`);
	const vehicle = getVehicle(game.vehicleId);
	if (vehicle) lines.push(`${userName} gets around by ${vehicle.name.toLowerCase()}.`);

	// A reputation at the casino, once the tally is big enough to be talked about
	const CASINO_REPUTATION = 2000;
	if (game.casinoNet >= CASINO_REPUTATION) {
		lines.push(`${userName} has had a lucky streak at the Gilded Ace casino, and it shows.`);
	} else if (game.casinoNet <= -CASINO_REPUTATION) {
		lines.push(`${userName} has been losing a lot of money at the Gilded Ace casino lately.`);
	}

	// Owning a place shows: people talk about who owns the bar
	const owned = parseOwned(game.ownedBusinesses).map(businessName);
	if (owned.length > 0) lines.push(`${userName} owns ${owned.length === 1 ? owned[0] : `${owned.slice(0, -1).join(', ')} and ${owned.at(-1)}`}.`);

	if (game.shopName) lines.push(`${userName} runs a small online shop called "${game.shopName}", selling cheap things that are posted straight from the supplier.`);

	// Reputation: what respectable people think, and what the other kind know
	const standing = standingTier(game).id;
	if (standing === 'scorned') lines.push(`People around town look down on ${userName}.`);
	else if (standing === 'known') lines.push(`People around town know ${userName} by name.`);
	else if (standing === 'respected') lines.push(`${userName} is respected around town.`);
	else if (standing === 'admired' || standing === 'pillar') lines.push(`${userName} is admired around town, someone people want to be seen with.`);
	const notoriety = notorietyTier(game).id;
	if (notoriety === 'dodgy') lines.push(`People around town know ${userName} as someone with dodgy friends.`);
	else if (notoriety === 'connected') lines.push(`People around town say ${userName} is connected: they know the wrong people, and the wrong people know them.`);
	else if (notoriety === 'notorious' || notoriety === 'legend') lines.push(`People talk about ${userName} in whispers: they say ${userName} is mixed up in serious crime.`);
	if (game.criminalRecord > 0) lines.push(`${userName} has a criminal record${game.criminalRecord > 1 ? ` (${game.criminalRecord} arrests)` : ''}.`);
	if (game.heat >= HEAT_WATCHED) lines.push(`The police have been asking questions about ${userName} lately.`);

	// A following on Lens, once it's big enough to be noticed
	const lens = influencerTier(game.followers);
	if (lens) lines.push(`${userName} has ${game.followers.toLocaleString('en-US')} followers on ${SOCIAL_APP_NAME}, a ${lens.label.toLowerCase()} around the city.`);

	// Living with someone shows (homeLife.ts)
	if (game.roommateCharacterId !== null && game.homeId) lines.push(`${userName} shares their flat with a roommate.`);

	return lines;
}

/** How work sees you, as a phrase (careers). */
function careerStanding(performance: number): string {
	if (performance >= 85) return 'doing outstandingly';
	if (performance >= 70) return 'doing well';
	if (performance >= 50) return 'getting by';
	if (performance >= 30) return 'slipping';
	return 'close to being fired';
}

/** The profile as one block for a scenario, or '' when there's nothing. */
export function profileBlock(game: Game, userName: string): string {
	const lines = profileLines(game, userName);
	return lines.length > 0 ? `About ${userName}: ${lines.join(' ')}` : '';
}
