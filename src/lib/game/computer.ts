/**
 * The home computer: bought at the electronics store (`ELECTRONICS_STORE_ID`),
 * set up at home, then used there through the desktop at `/computer`. Shared
 * by client and server; `computerService` runs it.
 *
 * - **One computer at a time** (`games.computerId`), the old one traded in
 *   against a better one, as with vehicles.
 * - **Set up where you live**: `games.computerHomeId` is the home it's set up
 *   in. Moving (or losing your home) leaves it boxed until you set it up
 *   again, so `computerReady(game)` compares the two.
 * - **Gigs** (freelance work found online) are the PC's own way to earn: they
 *   take time like a shift, pay by the skill they use, and a better computer
 *   pays more and opens the heavier ones.
 * - **Hacking** (Blackout, `hacking.ts`): a better computer breaks into better
 *   guarded targets, finds more of them at a time, copies faster and gives you longer before the trace closes.
 */
import type { SkillId } from './skills';

export const ELECTRONICS_STORE_ID = 'electronics';

export interface Computer {
	id: string;
	name: string;
	pitch: string;
	price: number;
	/** 1-3: what it can run. Heavier gigs need more, and pay more on more. */
	power: number;
	/** What the System app says it has. */
	specs: string;
}

export const COMPUTERS: readonly Computer[] = [
	{
		id: 'laptop',
		name: 'Refurbished Laptop',
		pitch: 'A sturdy ex-office laptop with a new battery. Fine for email, spreadsheets, and the sort of people who use their pet as a password.',
		price: 650,
		power: 1,
		specs: '4-core CPU · 8 GB RAM · 256 GB SSD · 14" screen'
	},
	{
		id: 'desktop',
		name: 'Desktop Tower',
		pitch: 'A proper tower with a big monitor, a keyboard that clicks and room to grow. Quick enough to get past Hardened security, says the clerk, for no reason.',
		price: 1800,
		power: 2,
		specs: '8-core CPU · 32 GB RAM · 1 TB SSD · 27" monitor'
	},
	{
		id: 'workstation',
		name: 'Creator Workstation',
		pitch: 'Two monitors, a graphics card that hums, and enough memory to edit film. Overkill for most. Opens anything, up to a Fortress.',
		price: 4800,
		power: 3,
		specs: '16-core CPU · 64 GB RAM · 4 TB SSD · RTX graphics · two 32" monitors'
	}
];

/** What a computer fetches traded in for another, as a share of its price. */
export const COMPUTER_TRADE_IN_SHARE = 0.4;

/** Hours it takes to buy one (browsing, the till, carrying the box out). */
export const BUY_COMPUTER_HOURS = 1;

/** Minutes to unbox and set it up at home. */
export const SETUP_MINUTES = 60;

/** Pay on a gig scales with the computer's power. */
export const POWER_PAY: Record<number, number> = { 1: 1, 2: 1.15, 3: 1.3 };

/** The random spread on a gig's pay: between these times what it's worth. */
export const GIG_LUCK = { min: 0.85, max: 1.15 } as const;

export function getComputer(id: string | null | undefined): Computer | null {
	return COMPUTERS.find((c) => c.id === id) ?? null;
}

export function computerTradeIn(computer: Computer | null): number {
	return computer ? Math.round(computer.price * COMPUTER_TRADE_IN_SHARE * 100) / 100 : 0;
}

/** You own one, and it's set up in the home you live in now. */
export function computerReady(game: { computerId: string | null; computerHomeId: string | null; homeId: string | null }): boolean {
	return !!getComputer(game.computerId) && game.homeId !== null && game.computerHomeId === game.homeId;
}

export interface Gig {
	id: string;
	title: string;
	/** What the client wants, as the listing says it. */
	brief: string;
	skill: SkillId;
	/** Skill level it takes to get picked. */
	minLevel: number;
	/** Computer power it takes to run. */
	minPower: number;
	minutes: number;
	/** Pay at level 0, and on top per level of the skill, before the computer and luck. */
	basePay: number;
	payPerLevel: number;
	/** Experience in its skill. */
	xp: number;
	/** For the time-passing screen. */
	label: string;
}

export const GIGS: readonly Gig[] = [
	{
		id: 'data-entry',
		title: 'Data entry',
		brief: 'Type up four hundred scanned invoices into a spreadsheet. Accuracy matters more than speed.',
		skill: 'logic',
		minLevel: 0,
		minPower: 1,
		minutes: 60,
		basePay: 14,
		payPerLevel: 2,
		xp: 4,
		label: 'Typing up invoices…'
	},
	{
		id: 'copywriting',
		title: 'Product copy',
		brief: 'Twenty short descriptions for a candle shop\'s new range. "Cosy" is banned.',
		skill: 'creativity',
		minLevel: 2,
		minPower: 1,
		minutes: 90,
		basePay: 25,
		payPerLevel: 6,
		xp: 8,
		label: 'Writing product copy…'
	},
	{
		id: 'moderation',
		title: 'Community moderator',
		brief: 'Keep a busy fan forum civil for an evening: answer questions, calm arguments, welcome new members.',
		skill: 'charisma',
		minLevel: 2,
		minPower: 1,
		minutes: 120,
		basePay: 30,
		payPerLevel: 7,
		xp: 8,
		label: 'Moderating the forum…'
	},
	{
		id: 'bookkeeping',
		title: 'Bookkeeping',
		brief: 'Reconcile a small bakery\'s accounts for the quarter and flag anything odd.',
		skill: 'logic',
		minLevel: 3,
		minPower: 1,
		minutes: 120,
		basePay: 45,
		payPerLevel: 8,
		xp: 10,
		label: 'Balancing the books…'
	},
	{
		id: 'web-design',
		title: 'Website design',
		brief: 'A one-page site for a dog groomer: bookings, prices, lots of photos of dogs.',
		skill: 'creativity',
		minLevel: 4,
		minPower: 2,
		minutes: 180,
		basePay: 90,
		payPerLevel: 14,
		xp: 14,
		label: 'Designing a website…'
	},
	{
		id: 'coding',
		title: 'Fix a web shop',
		brief: 'The checkout of a small online shop breaks on Tuesdays. Nobody knows why. Find out and fix it.',
		skill: 'logic',
		minLevel: 5,
		minPower: 2,
		minutes: 240,
		basePay: 150,
		payPerLevel: 20,
		xp: 18,
		label: 'Debugging the checkout…'
	},
	{
		id: 'video-editing',
		title: 'Edit a music video',
		brief: 'A local band shot four hours of footage. They need three minutes that look like a film.',
		skill: 'creativity',
		minLevel: 6,
		minPower: 3,
		minutes: 240,
		basePay: 200,
		payPerLevel: 25,
		xp: 18,
		label: 'Editing the video…'
	}
];

export function getGig(id: string | null | undefined): Gig | null {
	return GIGS.find((g) => g.id === id) ?? null;
}

/** Why you can't take a gig with these levels on this computer, or null if you can. */
export function gigProblem(gig: Gig, levels: Record<SkillId, number>, computer: Computer | null): string | null {
	if (!computer) return 'You need a computer';
	if (levels[gig.skill] < gig.minLevel) return `Needs ${gig.skill} level ${gig.minLevel}`;
	if (computer.power < gig.minPower) return `Needs a ${COMPUTERS.find((c) => c.power >= gig.minPower)?.name.toLowerCase() ?? 'better computer'}`;
	return null;
}

/** What a gig is worth to you before luck: your level in its skill, on this computer. */
export function expectedGigPay(gig: Gig, level: number, computer: Computer): number {
	return Math.round((gig.basePay + gig.payPerLevel * level) * (POWER_PAY[computer.power] ?? 1) * 100) / 100;
}

/**
 * Wallpapers: the art of a place in the city (it follows the time of day, as
 * the places do), or plain. Stored as `games.computerWallpaper`: a location
 * id, null for plain.
 */
export const WALLPAPER_PLACES = ['park', 'cafe', 'bar', 'ramen', 'apartment', 'office', 'gym', 'club'] as const;
