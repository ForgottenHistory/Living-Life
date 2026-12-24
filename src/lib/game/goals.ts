/**
 * Aspirations: what you're living for. Picked at setup (or later, from the
 * Goals panel), each is a short run of milestones checked by the `goals`
 * catch-up (goalsService) against a `GoalContext` built from the life. A
 * milestone, once reached, is stored (`life_milestones`) and stays reached even
 * if you later lose what got you there. Shared by client and server; pure.
 */
import { MAX_SKILL_LEVEL } from './skills';
import { DAYS_PER_WEEK } from './clock';

/** What the life looks like right now, for the milestone checks. */
export interface GoalContext {
	money: number;
	/** Cash plus shares at today's price and property, less rent owed. */
	netWorth: number;
	/** The home's rung on the ladder, 0 without a home. */
	homeTier: number;
	hasJob: boolean;
	jobRank: number;
	/** Your rank is the top of its career. */
	topRank: boolean;
	/** The highest skill level you have. */
	bestSkill: number;
	creativity: number;
	contacts: number;
	/** People in your phone at Friend (25) or better, Close Friend (70), Best Friend (150). */
	friends: number;
	closeFriends: number;
	bestFriends: number;
	/** Someone has stayed the night (ever, this life). */
	someoneStayed: boolean;
	/** A Best Friend who has stayed the night. */
	partner: boolean;
	/** Places where you're a regular. */
	regularAt: number;
	partiesHosted: number;
	/** Most guests at one of your parties. */
	biggestParty: number;
	casinoNet: number;
	/** Days in a row without a job (0 while employed). */
	daysFree: number;
}

export interface MilestoneCheck {
	done: boolean;
	/** For a bar: where you are and what it takes. */
	progress?: { current: number; target: number };
}

export interface Milestone {
	/** Stored as `<aspiration>:<id>`. */
	id: string;
	label: string;
	description: string;
	check: (c: GoalContext) => MilestoneCheck;
}

export interface Aspiration {
	id: string;
	label: string;
	/** One line for the setup form and the panel. */
	pitch: string;
	milestones: readonly Milestone[];
}

const atLeast = (current: number, target: number): MilestoneCheck => ({
	done: current >= target,
	progress: { current: Math.min(current, target), target }
});

const flag = (done: boolean): MilestoneCheck => ({ done });

/** Tunables for the milestone targets. */
export const GOAL_TARGETS = {
	tycoonCash: 1_000,
	tycoonWorth: 10_000,
	tycoonBigWorth: 100_000,
	socialContacts: 5,
	socialFriends: 3,
	socialManyFriends: 6,
	bigPartyGuests: 5,
	skilled: 5,
	freeWeek: DAYS_PER_WEEK,
	freeLong: DAYS_PER_WEEK * 2,
	freeLonger: DAYS_PER_WEEK * 4,
	freeCash: 2_000,
	freeBigCash: 5_000,
	freeCreativity: 3,
	luckyNet: 500
} as const;

const T = GOAL_TARGETS;

export const ASPIRATIONS: readonly Aspiration[] = [
	{
		id: 'tycoon',
		label: 'Tycoon',
		pitch: 'Money, and the view that comes with it: the penthouse at the top of the city.',
		milestones: [
			{ id: 'cash', label: 'Four figures', description: `Have ${T.tycoonCash.toLocaleString('en-US')} dollars in hand`, check: (c) => atLeast(c.money, T.tycoonCash) },
			{ id: 'move-up', label: 'Moving up', description: 'Live somewhere better than the studio', check: (c) => atLeast(c.homeTier, 2) },
			{ id: 'worth', label: 'Five figures', description: `A net worth of ${T.tycoonWorth.toLocaleString('en-US')} dollars`, check: (c) => atLeast(Math.floor(c.netWorth), T.tycoonWorth) },
			{ id: 'loft', label: 'Loft life', description: 'Live in the Riverside Loft or better', check: (c) => atLeast(c.homeTier, 3) },
			{ id: 'big-worth', label: 'Six figures', description: `A net worth of ${T.tycoonBigWorth.toLocaleString('en-US')} dollars`, check: (c) => atLeast(Math.floor(c.netWorth), T.tycoonBigWorth) },
			{ id: 'penthouse', label: 'Top of the city', description: 'Live in the Skyline Penthouse', check: (c) => atLeast(c.homeTier, 5) }
		]
	},
	{
		id: 'romantic',
		label: 'Romantic',
		pitch: 'Someone to come home to: get close to someone until they stay.',
		milestones: [
			{ id: 'number', label: 'A number', description: 'Swap numbers with someone', check: (c) => atLeast(c.contacts, 1) },
			{ id: 'friend', label: 'Getting closer', description: 'Become friends with someone', check: (c) => atLeast(c.friends, 1) },
			{ id: 'close', label: 'Close', description: 'Become close friends with someone', check: (c) => atLeast(c.closeFriends, 1) },
			{ id: 'stayed', label: 'Stay the night', description: 'Have someone stay the night', check: (c) => flag(c.someoneStayed) },
			{ id: 'partner', label: 'Partner', description: "Be someone's best friend, and have them stay the night", check: (c) => flag(c.partner) }
		]
	},
	{
		id: 'socialite',
		label: 'Socialite',
		pitch: 'Know everyone, be known everywhere, and throw the party people talk about.',
		milestones: [
			{ id: 'contacts', label: 'Phone book', description: `${T.socialContacts} people in your phone`, check: (c) => atLeast(c.contacts, T.socialContacts) },
			{ id: 'regular', label: 'A regular', description: 'Become a regular somewhere', check: (c) => atLeast(c.regularAt, 1) },
			{ id: 'friends', label: 'Inner circle', description: `${T.socialFriends} friends`, check: (c) => atLeast(c.friends, T.socialFriends) },
			{ id: 'host', label: 'Host', description: 'Throw a party at your place', check: (c) => atLeast(c.partiesHosted, 1) },
			{ id: 'big-party', label: 'Big night', description: `A party with ${T.bigPartyGuests} guests or more`, check: (c) => atLeast(c.biggestParty, T.bigPartyGuests) },
			{ id: 'popular', label: 'Popular', description: `${T.socialManyFriends} friends`, check: (c) => atLeast(c.friends, T.socialManyFriends) }
		]
	},
	{
		id: 'self-made',
		label: 'Self-made',
		pitch: 'Master a craft and climb a career all the way to the top.',
		milestones: [
			{ id: 'hired', label: 'Hired', description: 'Get a job', check: (c) => flag(c.hasJob) },
			{ id: 'promoted', label: 'Promoted', description: 'Earn a promotion', check: (c) => atLeast(c.jobRank, 1) },
			{ id: 'skilled', label: 'Skilled', description: `A skill to level ${T.skilled}`, check: (c) => atLeast(c.bestSkill, T.skilled) },
			{ id: 'master', label: 'Master', description: `A skill to level ${MAX_SKILL_LEVEL}`, check: (c) => atLeast(c.bestSkill, MAX_SKILL_LEVEL) },
			{ id: 'top', label: 'Top of the ladder', description: 'Reach the top rank of a career', check: (c) => flag(c.hasJob && c.topRank) }
		]
	},
	{
		id: 'free-spirit',
		label: 'Free Spirit',
		pitch: 'No boss, no shifts: live off art, busking and luck.',
		milestones: [
			{ id: 'week', label: 'Off the clock', description: 'A week without a job', check: (c) => atLeast(c.daysFree, T.freeWeek) },
			{ id: 'creative', label: 'Make something', description: `Creativity to level ${T.freeCreativity}`, check: (c) => atLeast(c.creativity, T.freeCreativity) },
			{ id: 'lucky', label: 'Lucky streak', description: `${T.luckyNet} dollars up at the casino`, check: (c) => atLeast(Math.floor(c.casinoNet), T.luckyNet) },
			{
				id: 'solvent',
				label: 'Getting by',
				description: `Two weeks without a job, with ${T.freeCash.toLocaleString('en-US')} dollars in hand`,
				check: (c) => ({ done: c.daysFree >= T.freeLong && c.money >= T.freeCash, progress: { current: Math.min(c.daysFree, T.freeLong), target: T.freeLong } })
			},
			{
				id: 'dream',
				label: 'Living the dream',
				description: `Four weeks without a job, with ${T.freeBigCash.toLocaleString('en-US')} dollars in hand`,
				check: (c) => ({ done: c.daysFree >= T.freeLonger && c.money >= T.freeBigCash, progress: { current: Math.min(c.daysFree, T.freeLonger), target: T.freeLonger } })
			}
		]
	}
];

export function getAspiration(id: string | null | undefined): Aspiration | null {
	if (!id) return null;
	return ASPIRATIONS.find((a) => a.id === id) ?? null;
}

/** The key a milestone is stored under. */
export function milestoneKey(aspiration: Aspiration, milestone: Milestone): string {
	return `${aspiration.id}:${milestone.id}`;
}

/** Find a stored milestone by its key, for listing (null if the aspiration or milestone is gone). */
export function milestoneByKey(key: string): { aspiration: Aspiration; milestone: Milestone } | null {
	const [aspirationId, milestoneId] = key.split(':');
	const aspiration = getAspiration(aspirationId);
	const milestone = aspiration?.milestones.find((m) => m.id === milestoneId);
	return aspiration && milestone ? { aspiration, milestone } : null;
}

// ── Life chapters ──

/** A chapter of your story is written every this many weeks (and at each milestone). */
export const CHAPTER_EVERY_WEEKS = 2;
