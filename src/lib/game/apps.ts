/**
 * The phone's apps: **Spark** (dating) and **Lens** (the social feed).
 * Tunables and pure helpers shared by client and server; the services are
 * `datingService` and `socialService`.
 */
import { getHome } from './homes';
import { jobFor } from './jobs';
import { skillLevel } from './skills';
import { getOutfit } from './wardrobe';
import { eventsAt } from './events';
import { getLocation, isOpenAt, LOCATIONS, type Location } from './city';
import type { PhaseId } from './clock';
import { PHOTO_REACH, TREND_REACH } from './lens';
import { isWrongNumberContact } from './unknownNumbers';
import { isWebContact } from './web';

export const DATING_APP_NAME = 'Spark';
export const SOCIAL_APP_NAME = 'Lens';

// ── Spark ──

/**
 * `contacts.locationId` of someone you matched with on Spark rather than met
 * in person. Not a city location: `getLocation()` would fall back to the
 * apartment, so read it through `metPlaceLabel`.
 */
export const APP_LOCATION_ID = 'app:spark';

export function isAppMatch(locationId: string): boolean {
	return locationId === APP_LOCATION_ID;
}

/**
 * `contacts.locationId` of someone you got talking to on Lens (following each
 * other, then a message) rather than met in person or matched with.
 */
export const LENS_LOCATION_ID = 'app:lens';

export function isLensContact(locationId: string): boolean {
	return locationId === LENS_LOCATION_ID;
}

/** Where you got someone's number, for lists: a place's name, or the app's. */
export function metPlaceLabel(locationId: string): string {
	if (isAppMatch(locationId)) return DATING_APP_NAME;
	if (isLensContact(locationId)) return SOCIAL_APP_NAME;
	if (isWrongNumberContact(locationId)) return 'a wrong number';
	if (isWebContact(locationId)) return 'Missed Connections';
	return getLocation(locationId).name;
}

/** How you came to have someone's number, for lists: "Met at Corner Café", "Matched on Spark", "Met on Lens". */
export function metLabel(locationId: string): string {
	if (isAppMatch(locationId)) return `Matched on ${DATING_APP_NAME}`;
	if (isLensContact(locationId)) return `Met on ${SOCIAL_APP_NAME}`;
	if (isWrongNumberContact(locationId)) return 'Texted the wrong number';
	if (isWebContact(locationId)) return 'Found you on Missed Connections';
	return `Met at ${getLocation(locationId).name}`;
}

/** A like's chance of matching with nothing going for you. */
export const MATCH_BASE_CHANCE = 0.3;
/** Added per charisma level. */
export const MATCH_PER_CHARISMA = 0.04;
/** Added per outfit tier above the first (your photos). */
export const MATCH_PER_OUTFIT_TIER = 0.06;
/** Added per home tier above the first (it shows in the background). */
export const MATCH_PER_HOME_TIER = 0.03;
/** Added per rank you've climbed at work. */
export const MATCH_PER_JOB_RANK = 0.02;
/** However good your profile, some people just aren't interested. */
export const MATCH_MAX_CHANCE = 0.9;

/** Characters of the trimmed bio shown until (or instead of) an LLM one. */
export const BIO_CHARS = 220;
/** Bios the deck asks the Content LLM for ahead of the cards you're looking at. */
export const BIO_PREFETCH = 3;

type ProfileGame = {
	skills: string;
	outfitId?: string | null;
	homeId?: string | null;
	jobId: string | null;
	jobRank?: number | null;
};

/** What a like's match chance is made of, for the page to show. */
export function matchFactors(game: ProfileGame): { label: string; value: number }[] {
	const factors = [
		{ label: 'Charisma', value: skillLevel(game.skills, 'charisma') * MATCH_PER_CHARISMA },
		{ label: 'Outfit', value: (getOutfit(game.outfitId).tier - 1) * MATCH_PER_OUTFIT_TIER },
		{ label: 'Home', value: Math.max(0, (getHome(game.homeId)?.tier ?? 1) - 1) * MATCH_PER_HOME_TIER },
		{ label: 'Career', value: (jobFor(game)?.rank ?? 0) * MATCH_PER_JOB_RANK }
	];
	return factors.filter((f) => f.value > 0);
}

/** The chance a like turns into a match. */
export function matchChance(game: ProfileGame): number {
	const total = MATCH_BASE_CHANCE + matchFactors(game).reduce((sum, f) => sum + f.value, 0);
	return Math.min(MATCH_MAX_CHANCE, total);
}

/** A card's description cut to a profile bio: whole sentences up to `max`. */
export function trimBio(text: string, name: string, max = BIO_CHARS): string {
	const clean = text
		.replace(/\{\{char\}\}/gi, name)
		.replace(/\{\{user\}\}/gi, 'you')
		.replace(/[*_#>`]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max);
	const sentence = cut.lastIndexOf('. ');
	if (sentence > max / 3) return cut.slice(0, sentence + 1);
	const space = cut.lastIndexOf(' ');
	return `${cut.slice(0, space > 0 ? space : max).replace(/[,;:]$/, '')}…`;
}

// ── Lens ──

/** Posts all characters together make in an average day, however many there are, spread over POSTING_HOURS. */
export const CHARACTER_POSTS_PER_DAY = 4;
/** Hours people post in (from, to: 08:00 up to midnight). */
export const POSTING_HOURS = { from: 8, to: 24 } as const;
/** Likes a contact's post gets from their own followers: a random number up to this. */
export const NPC_POST_LIKES = 40;

/** Followers a post of yours brings with nothing going for you. */
export const POST_BASE_FOLLOWERS = 3;
/** Per home tier, outfit tier and job rank (each). */
export const POST_FOLLOWERS_PER_TIER = 2;
/** Per charisma or creativity level (each). */
export const POST_FOLLOWERS_PER_LEVEL = 1;
/** Posting from an event that's on where you are. */
export const POST_EVENT_FOLLOWERS = 8;
/** Posting from a night out. */
export const POST_NIGHTLIFE_FOLLOWERS = 3;
/** Share of your followers whose friends see a post and follow you too. */
export const POST_NETWORK_SHARE = 0.03;
/** Each earlier post of yours today multiplies the next one's reach by this. */
export const SAME_DAY_FALLOFF = 0.5;
/** Strangers from the library who come across a post of yours, before luck… */
export const POST_STRANGERS = 2;
/** …plus this per follower the post brings. */
export const POST_STRANGERS_PER_FOLLOWER = 0.25;
/** Chance a stranger who liked it comments too. */
export const STRANGER_COMMENT_CHANCE = 0.35;
/** Likes per follower who sees a post (a random share of your followers). */
export const POST_LIKE_SHARE = 0.15;
/** Longest caption. */
export const CAPTION_MAX = 280;
/** Chance the poster replies to your comment. */
export const COMMENT_REPLY_CHANCE = 0.7;

/** Followers it takes to earn from Lens, and what a week pays at each tier. */
export const INFLUENCER_TIERS = [
	{ followers: 250, label: 'Micro-influencer', weekly: 60 },
	{ followers: 1000, label: 'Rising creator', weekly: 220 },
	{ followers: 5000, label: 'Influencer', weekly: 800 },
	{ followers: 20000, label: 'Local celebrity', weekly: 2500 }
] as const;

export type InfluencerTier = (typeof INFLUENCER_TIERS)[number];

export function influencerTier(followers: number): InfluencerTier | null {
	let tier: InfluencerTier | null = null;
	for (const t of INFLUENCER_TIERS) if (followers >= t.followers) tier = t;
	return tier;
}

export function nextInfluencerTier(followers: number): InfluencerTier | null {
	return INFLUENCER_TIERS.find((t) => followers < t.followers) ?? null;
}

type PostGame = ProfileGame & { id: number; followers: number; locationId: string; day: number; hour: number };

/** What a post carries besides where and when: a photo, a trending tag (`$lib/game/lens.ts`). */
export interface PostExtras {
	photo?: boolean;
	trending?: boolean;
}

/** What a post of yours from here, now, is worth in reach: the pieces, before luck. */
export function postReach(game: PostGame, extras: PostExtras = {}): { label: string; value: number }[] {
	const place = getLocation(game.locationId);
	const pieces = [
		{ label: 'Base', value: POST_BASE_FOLLOWERS },
		{ label: 'Home', value: Math.max(0, (getHome(game.homeId)?.tier ?? 1) - 1) * POST_FOLLOWERS_PER_TIER },
		{ label: 'Outfit', value: (getOutfit(game.outfitId).tier - 1) * POST_FOLLOWERS_PER_TIER },
		{ label: 'Career', value: (jobFor(game)?.rank ?? 0) * POST_FOLLOWERS_PER_TIER },
		{
			label: 'Charm',
			value: (skillLevel(game.skills, 'charisma') + skillLevel(game.skills, 'creativity')) * POST_FOLLOWERS_PER_LEVEL
		},
		{ label: 'Event', value: eventsAt(game.locationId, game.day, game.hour).length > 0 ? POST_EVENT_FOLLOWERS : 0 },
		{ label: 'Night out', value: place.kind === 'nightlife' ? POST_NIGHTLIFE_FOLLOWERS : 0 },
		{ label: 'Photo', value: extras.photo ? PHOTO_REACH : 0 },
		{ label: 'Trending', value: extras.trending ? TREND_REACH : 0 },
		{ label: 'Network', value: Math.round(game.followers * POST_NETWORK_SHARE) }
	];
	return pieces.filter((p) => p.value > 0);
}

/** Followers a post brings: reach × luck (0.5-1.5) × the same-day falloff. */
export function followersFor(game: PostGame, postsToday: number, luck: number, extras: PostExtras = {}): number {
	const reach = postReach(game, extras).reduce((sum, p) => sum + p.value, 0);
	return Math.max(0, Math.round(reach * (0.5 + luck) * Math.pow(SAME_DAY_FALLOFF, postsToday)));
}

/** How many strangers come across a post of yours: more the further it reaches, × luck (0.5-1.5). */
export function strangersFor(followersGained: number, postsToday: number, luck: number): number {
	const reached = POST_STRANGERS * Math.pow(SAME_DAY_FALLOFF, postsToday) + followersGained * POST_STRANGERS_PER_FOLLOWER;
	return Math.round(reached * (0.5 + luck));
}

/** Somewhere a contact could plausibly post from at this hour: a public place that's open. */
export function postingPlaces(hour: number): Location[] {
	return LOCATIONS.filter((l) => l.isPublic && isOpenAt(l, hour));
}

/**
 * Placeholder posts, saved hidden while the Content LLM writes the real one
 * (dropped if it can't): a line per phase, `{place}` filled with where they are.
 */
export const TEMPLATE_POSTS: Record<PhaseId, readonly string[]> = {
	morning: [
		'Coffee first, people later. {place}',
		'Early start at {place}. Somebody tell me why I agreed to this.',
		'Morning light at {place} hits different.',
		'Up and out. {place} before the crowds.',
		'Hot take: anyone who says they "love mornings" is lying to you.',
		'Who decided 8am was a reasonable time for anything. Name and address.'
	],
	afternoon: [
		'Afternoon slump, fought off at {place}.',
		'Stole an hour for myself at {place}.',
		'Not me pretending to be productive at {place}.',
		'Sun\'s out. {place} it is.',
		'Someone in here is on speakerphone and I know way too much about their divorce now.',
		'Ate a salad for lunch. Expecting an award.'
	],
	evening: [
		'Evening plans: {place} and zero responsibilities.',
		'Good food, better company. {place}',
		'Finally off the clock. {place}',
		'Golden hour at {place}. No filter.',
		'Some people really show you who they are. Noted.',
		'Outfit is doing all the work tonight and I\'m letting it.'
	],
	night: [
		'Can\'t sleep, so: {place}.',
		'Late one at {place}. Don\'t judge.',
		'The city\'s different after dark. {place}',
		'One more and then home. Probably. {place}',
		'2am thought: I should not be allowed to text anyone after midnight.',
		'Not saying who but I saw what you posted. Interesting choice.'
	]
};

/** The poster's offline replies to a comment. */
export const TEMPLATE_REPLIES: readonly string[] = ['Haha thank you!', 'Right?!', 'You should come next time.', 'Stop it 😄', '❤️'];

/** Relationship points (contacts.relationship) for commenting on someone's post. */
export const COMMENT_RELATIONSHIP_POINTS = 1;
