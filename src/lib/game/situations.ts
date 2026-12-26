/**
 * Situations: encounters where nobody walks up to anybody. The place throws
 * you together (stuck in the same queue, one machine left at the gym, the
 * last table) and talking is a side effect of the moment, not anyone's plan.
 * Shared by client (the encounter card) and server (the roll, the scenario).
 *
 * Authored per location id, like meals and jobs. A situation's id is stored in
 * `games.encounterApproach` as `situation:<id>`, so renaming one is free but
 * changing or removing an id leaves the scenario without its line (it then
 * reads as running into them).
 */

import { phaseAt, type PhaseId } from './clock';

export interface Situation {
	id: string;
	/** The location it happens at. */
	locationId: string;
	/** Phases it fits; every phase when absent. */
	phases?: PhaseId[];
	/** The card's small label, e.g. "Stuck in the queue". */
	label: string;
	/** The card's line; `{name}` is who it is ("Someone" while a stranger). */
	title: string;
	/**
	 * The scenario's line: what's happening, with `{user}` and `{char}`. Says
	 * what puts them side by side, never that either is interested in the other.
	 */
	line: string;
	/** Never by chance: only something you do brings it about. */
	arranged?: boolean;
}

export const SITUATIONS: readonly Situation[] = [
	// Corner Café
	{
		id: 'cafe-queue',
		locationId: 'cafe',
		label: 'Stuck in the queue',
		title: '{name} is stuck in the queue with you.',
		line: '{user} and {char} are standing in the same slow queue at the counter, which hasn\'t moved in a while because the card machine keeps failing.'
	},
	{
		id: 'cafe-order-mixup',
		locationId: 'cafe',
		label: 'A mixed-up order',
		title: '{name} picked up your order by mistake.',
		line: 'The barista called out a name that sounds like both of theirs, and {char} picked up the drink {user} ordered. Now they are both standing at the pick-up counter with one cup between them.'
	},
	{
		id: 'cafe-last-table',
		locationId: 'cafe',
		phases: ['morning', 'afternoon'],
		label: 'The last free seat',
		title: '{name} is at the only table with a free seat.',
		line: 'The café is full, and the only free seat is across from {char} at a small table. {user} has just asked if it\'s taken, or is about to.'
	},
	// City Park
	{
		id: 'park-dog',
		locationId: 'park',
		phases: ['morning', 'afternoon', 'evening'],
		label: 'A runaway dog',
		title: 'A loose dog has brought you and {name} together.',
		line: 'Someone\'s dog has slipped its lead and is running loops around the path, and {user} and {char} are the two people nearest to it, both trying to catch it.'
	},
	{
		id: 'park-bench-shelter',
		locationId: 'park',
		label: 'Sheltering together',
		title: '{name} is sheltering under the same tree.',
		line: 'A sudden shower has sent {user} and {char} under the same big tree by the path, the only cover nearby, waiting for it to pass.'
	},
	{
		id: 'park-frisbee',
		locationId: 'park',
		phases: ['afternoon', 'evening'],
		label: 'A stray frisbee',
		title: '{name}\'s frisbee just landed at your feet.',
		line: 'A frisbee from {char}\'s game has just landed at {user}\'s feet, and {char} has jogged over to get it back.'
	},
	// Office
	{
		id: 'office-lift',
		locationId: 'office',
		label: 'Stuck in the lift',
		title: 'The lift has stopped with you and {name} inside.',
		line: 'The lift has stopped between floors with only {user} and {char} inside. The emergency button says someone is on their way.'
	},
	{
		id: 'office-printer',
		locationId: 'office',
		phases: ['morning', 'afternoon'],
		label: 'The printer jammed',
		title: '{name} is waiting at the jammed printer too.',
		line: 'The shared printer has jammed with both of their jobs in it, and {user} and {char} are standing at it, neither sure how to open the thing.'
	},
	{
		id: 'office-lunch',
		locationId: 'office',
		arranged: true,
		label: 'Lunch break',
		title: '{name} is having lunch with you.',
		line: '{user} and {char} are on their lunch break together in the office canteen, trays in front of them, with half an hour before anyone expects them back at their desks.'
	},
	// The Low Light (bar)
	{
		id: 'bar-crowded-bar',
		locationId: 'bar',
		label: 'Waiting to be served',
		title: '{name} is wedged next to you at the bar.',
		line: 'The bar is three deep, and {user} and {char} are wedged side by side at the counter, both waving at a bartender who keeps serving everyone else.'
	},
	{
		id: 'bar-quiz-team',
		locationId: 'bar',
		phases: ['evening', 'night'],
		label: 'Short-handed',
		title: 'The bartender sat you at {name}\'s table.',
		line: 'Every table is taken, and the bartender has waved {user} over to share {char}\'s table, the only one with room. Neither of them asked for this.'
	},
	// The Brass Monkey (club)
	{
		id: 'club-coat-check',
		locationId: 'club',
		phases: ['night'],
		label: 'The coat check',
		title: '{name} is in the coat check line with you.',
		line: '{user} and {char} are in the long line for the coat check, which is moving at the speed of one bored attendant.'
	},
	{
		id: 'club-smoking-area',
		locationId: 'club',
		phases: ['night'],
		label: 'Getting some air',
		title: '{name} is out in the smoking area too.',
		line: '{user} and {char} have both stepped out into the small smoking area for some air, where the music is only a thud through the wall.'
	},
	// City Gym
	{
		id: 'gym-last-machine',
		locationId: 'gym',
		label: 'One machine left',
		title: '{name} is heading for the last free machine too.',
		line: 'Every machine of its kind is taken but one, and {user} and {char} have both just reached for it at the same moment.'
	},
	{
		id: 'gym-sharing-rack',
		locationId: 'gym',
		label: 'Sharing a rack',
		title: '{name} asks to work in with you.',
		line: 'The gym is busy, and {char} has ended up sharing the same rack as {user}, taking turns between sets.'
	},
	// Noodle Lantern (ramen)
	{
		id: 'ramen-counter',
		locationId: 'ramen',
		label: 'At the counter',
		title: '{name} is on the next stool at the counter.',
		line: 'The only free stools were at the counter, so {user} and {char} are sitting elbow to elbow, both waiting on their bowls.'
	},
	{
		id: 'ramen-wrong-bowl',
		locationId: 'ramen',
		label: 'The wrong bowl',
		title: 'You and {name} got each other\'s bowls.',
		line: 'The server has just put {user}\'s bowl in front of {char} and {char}\'s in front of {user}, and they\'re sitting next to each other at the counter working it out.'
	},
	// Keystone Realty
	{
		id: 'realty-waiting',
		locationId: 'realty',
		label: 'In the waiting area',
		title: '{name} is waiting for an agent too.',
		line: '{user} and {char} are in the waiting area at the estate agents, both waiting for an agent who is "just finishing a call".'
	},
	// FreshWay Supermarket
	{
		id: 'market-self-checkout',
		locationId: 'market',
		label: 'Self-checkout trouble',
		title: '{name} is stuck at the next self-checkout.',
		line: 'Both self-checkouts on the end are flashing "unexpected item in bagging area", and {user} and {char} are standing at them side by side, waiting for the one staff member.'
	},
	{
		id: 'market-last-item',
		locationId: 'market',
		label: 'The last one on the shelf',
		title: '{name} just reached for the same thing as you.',
		line: '{user} and {char} have both just reached for the last one of the same thing on the shelf.'
	},
	// Riverside Community College
	{
		id: 'college-vending',
		locationId: 'college',
		label: 'A stuck vending machine',
		title: '{name} is staring at the stuck vending machine too.',
		line: 'The vending machine in the corridor has eaten {char}\'s money and is holding a snack hanging by its corner, and {user} is next in line for it.'
	},
	{
		id: 'college-paired',
		locationId: 'college',
		phases: ['afternoon', 'evening'],
		label: 'Paired up',
		title: 'The lecturer paired you with {name}.',
		line: 'A lecturer has paired {user} and {char} off for a short exercise in a classroom here, for no better reason than that they were sitting nearest each other.'
	},
	// Wheels & Deals
	{
		id: 'wheels-test-drive',
		locationId: 'wheels',
		label: 'The same car',
		title: '{name} is looking at the same one as you.',
		line: '{user} and {char} are both looking over the same vehicle on the lot, and the salesperson has gone off to find the keys.'
	},
	// Thread & Needle
	{
		id: 'boutique-fitting',
		locationId: 'boutique',
		label: 'The fitting room queue',
		title: '{name} is waiting for a fitting room too.',
		line: 'There is one fitting room working, and {user} and {char} are waiting outside it with their arms full.'
	},
	// Electronics
	{
		id: 'electronics-demo',
		locationId: 'electronics',
		label: 'The only demo unit',
		title: '{name} is at the only working demo unit.',
		line: 'Only one demo unit on the display is working, and {user} and {char} are both standing at it, waiting for the other to finish.'
	},
	// The Gilded Ace (casino)
	{
		id: 'casino-cashier',
		locationId: 'casino',
		label: 'The cashier\'s cage',
		title: '{name} is in line at the cashier with you.',
		line: '{user} and {char} are in the line at the cashier\'s cage, where one teller is counting out someone\'s chips very slowly.'
	},
	{
		id: 'casino-table',
		locationId: 'casino',
		label: 'The last seat at the table',
		title: '{name} is in the seat next to you at the table.',
		line: 'The only open seat at the table was next to {char}, and {user} has just sat down in it while the dealer shuffles.'
	},
	// The Cold Store (fight club)
	{
		id: 'fightclub-ropes',
		locationId: 'fightclub',
		phases: ['evening', 'night'],
		label: 'Up against the ropes',
		title: '{name} is squashed up against the ropes next to you.',
		line: 'A fight is on, and the crowd has pushed {user} and {char} up against the ropes side by side, close enough to have to lean back from the punches.'
	},
	{
		id: 'fightclub-wraps',
		locationId: 'fightclub',
		phases: ['afternoon'],
		label: 'The last hand wraps',
		title: '{name} is after the last pair of hand wraps too.',
		line: 'There is one clean pair of hand wraps left in the box by the bags, and {user} and {char} have each got hold of one of them.'
	},
	// Central Precinct
	{
		id: 'station-waiting',
		locationId: 'station',
		label: 'The front desk',
		title: '{name} is waiting at the front desk too.',
		line: '{user} and {char} are on the plastic chairs in the precinct\'s front room, both waiting for the desk officer to call their number.'
	}
];

export function getSituation(id: string): Situation | null {
	return SITUATIONS.find((s) => s.id === id) ?? null;
}

/** The situations that could happen at a place at this hour. */
export function situationsAt(locationId: string, hour: number): Situation[] {
	const phase = phaseAt(hour).id;
	return SITUATIONS.filter((s) => !s.arranged && s.locationId === locationId && (!s.phases || s.phases.includes(phase)));
}

/** The situation's id from a stored approach (`situation:<id>`), else null. */
export function situationIdOf(approach: string | null | undefined): string | null {
	return approach?.startsWith('situation:') ? approach.slice('situation:'.length) : null;
}

/** Fill `{user}`, `{char}` and `{name}` in a situation's text. */
export function fillSituation(text: string, names: { user?: string; char?: string; name?: string }): string {
	return text
		.replace(/\{user\}/g, () => names.user ?? '')
		.replace(/\{char\}/g, () => names.char ?? '')
		.replace(/\{name\}/g, () => names.name ?? '');
}
