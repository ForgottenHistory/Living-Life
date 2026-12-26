/**
 * Ways in, for Blackout's scanner: somebody slipped up, and for a while there's
 * an opening. The scanner has room for a few at a time, by the computer's
 * power, so however many people live here you make do with what's open. The slip
 * decides where the hack starts and how it plays. A new slip is only data; ids
 * are stored (`hack_openings.slip`). `hackOpeningService` has them come and go.
 */
import { LOCATIONS, openThrough, type Location, type LocationKindId } from './city';
import { addMinutes } from './clock';
import type { Tier } from './hacking';

type Rng = () => number;

/** How many openings the scanner finds at once, by the computer's power. */
export const SCANNER_SLOTS: Record<number, number> = { 1: 3, 2: 5, 3: 7 };
export const scannerSlots = (power: number) => SCANNER_SLOTS[power] ?? SCANNER_SLOTS[1];

/** What a target is, for what a slip looks like there. */
export type TargetKind = 'person' | 'mark';

export interface Slip {
	id: string;
	/** What went wrong; `{place}` is where they are. */
	label: Partial<Record<TargetKind, string>>;
	/** Where you start and what's different, in a line. */
	start: Partial<Record<TargetKind, string>>;
	/** How it opens in the terminal. */
	line: string;
	/** The machine you start on, the first of these there is; none = outside, at the front door. */
	entry: Partial<Record<TargetKind, readonly string[]>>;
	/** How many hours it stays open. */
	hours: readonly [number, number];
	/** How often it comes up against the others. */
	weight: number;
	/** What it does to the time a trace takes, and to the chance they notice. */
	trace?: number;
	notice?: number;
}

export const SLIPS = [
	{
		id: 'wifi',
		label: { person: 'On the wifi at {place}' },
		start: { person: "You start inside their phone. Gone when they go home." },
		line: 'same wifi, no questions asked. you are on the phone.',
		entry: { person: ['phone'] },
		hours: [2, 5],
		weight: 14
	},
	{
		id: 'link',
		label: { person: 'Clicked a bad link', mark: 'Somebody clicked a bad link' },
		start: { person: 'You start inside their laptop. Easier to notice.', mark: 'You start inside the office. Easier to notice.' },
		line: 'they clicked it. you are already inside.',
		entry: { person: ['laptop'], mark: ['mail', 'office'] },
		hours: [8, 24],
		weight: 5,
		notice: 1.6
	},
	{
		id: 'leak',
		label: { person: 'Reused a leaked password', mark: 'A leaked password still works' },
		start: { person: 'You walk in as them. The trace is slower.', mark: 'You walk in as staff. The trace is slower.' },
		line: 'password accepted. they think you live here.',
		entry: { person: ['router'], mark: ['edge'] },
		hours: [18, 36],
		weight: 2,
		trace: 1.15
	},
	{
		id: 'router',
		label: { person: 'Never updated the router', mark: 'Never updated the firewall' },
		start: { person: 'You start at the front door. Open for days.', mark: 'You start at the front door. Open for days.' },
		line: 'an old hole, still there. you are at the front door.',
		entry: {},
		hours: [48, 96],
		weight: 1
	}
] as const satisfies readonly Slip[];

export type SlipId = (typeof SLIPS)[number]['id'];

export function getSlip(id: string | null | undefined): (Slip & { id: SlipId }) | null {
	return SLIPS.find((s) => s.id === id) ?? null;
}

/** Hours before a slot that closed finds something else. */
const GAP_HOURS = [1, 4] as const;
const between = ([min, max]: readonly [number, number], rng: Rng) => min + rng() * (max - min);
export const scanMinutes = (rng: Rng) => Math.round(between(GAP_HOURS, rng) * 60);

/** Where people sit on somebody else's wifi. */
const WIFI_KINDS: readonly LocationKindId[] = ['food', 'nightlife', 'learning'];

/** What went wrong this time, where, and for how long (minutes), from `opensAt` on (absolute game minutes). */
export function makeSlip(kind: TargetKind, opensAt: number, rng: Rng): { slip: SlipId; placeId: string | null; minutes: number } {
	const all: readonly (Slip & { id: SlipId })[] = SLIPS.filter((s) => kind in s.label);
	const { hour, minute } = addMinutes(1, 0, 0, opensAt);
	const dealt = all.map((s) => ({ s, minutes: Math.round(between(s.hours, rng) * 60) }));
	const places: Location[] = LOCATIONS.filter((l) => l.isPublic && WIFI_KINDS.includes(l.kind));
	const openFor = (minutes: number) => places.filter((l) => openThrough(l, hour, minute, minutes));
	// Nobody's on the wifi of a place that's shut
	const fits = dealt.filter(({ s, minutes }) => s.id !== 'wifi' || openFor(minutes).length > 0);
	let roll = rng() * fits.reduce((sum, { s }) => sum + s.weight, 0);
	const { s, minutes } = fits.find(({ s }) => (roll -= s.weight) < 0) ?? fits[0];
	const at = s.id === 'wifi' ? openFor(minutes) : [];
	return { slip: s.id, placeId: at.length > 0 ? at[Math.floor(rng() * at.length)].id : null, minutes };
}

/** A paid job's way in, the same as long as the job is: never one that starts you on what they want. */
export function jobSlip(kind: TargetKind, rng: Rng): SlipId {
	const ids: SlipId[] = kind === 'person' ? ['link', 'leak', 'router'] : ['leak', 'router'];
	return ids[Math.floor(rng() * ids.length)];
}

// ── Who it is ──

/** How often it's a business (theirs stay open longer, so there are more of them than this), and how often a person is one you know. */
export const MARK_SHARE = 0.15;
export const KNOWN_SHARE = 0.5;
/** How often the scanner can tell who it is, when it's someone you know. */
export const NAMED_CHANCE = 0.4;

// ── Bait ──

/** A link sent to one person: hours until you know, and how long the way in lasts if they click. */
const BAIT_HOURS = [30, 72] as const;
const BAIT_OPEN_HOURS = [24, 36] as const;
export const baitMinutes = (rng: Rng) => Math.round(between(BAIT_HOURS, rng) * 60);
export const baitOpenMinutes = (rng: Rng) => Math.round(between(BAIT_OPEN_HOURS, rng) * 60);
const BAIT_CHANCE: Record<Tier, number> = { 1: 0.7, 2: 0.55, 3: 0.4 };
const BAIT_PER_LEVEL = 0.01;
export const baitChance = (tier: Tier, level: number) => BAIT_CHANCE[tier] + BAIT_PER_LEVEL * level;
