/**
 * Lens, the social app (somewhere between a photo feed and a timeline):
 * accounts and handles, who follows whom, today's trending tags, photo posts
 * and the notifications you get. Pure helpers and tunables shared by client
 * and server; the service is `socialService`. The older Lens tunables
 * (posting rate, reach, influencer tiers) stay in `apps.ts`.
 */
import { newsEffect, seeded } from './news';
import { eventsOn, type CityEvent } from './events';
import { seasonOf } from './seasons';
import { holidayOn } from './holidays';
import { weekday } from './clock';
import { getLocation, sceneImage } from './city';

// ── Photos ──

/** Chance a character's post comes with a photo of where they are; most are text. */
export const PHOTO_POST_CHANCE = 0.2;
/** Reach (followers before luck) a photo adds to a post of yours. */
export const PHOTO_REACH = 4;

/** The photo a post from `locationId` at `hour` shows: the place's art then, or null (somewhere with no art). */
export function postPhoto(locationId: string, hour: number): string | null {
	return sceneImage(getLocation(locationId), hour);
}

// ── What people remember ──

/** Days your posts stay on the mind of people who saw them (texts and encounters). */
export const LENS_TALK_DAYS = 3;

// ── Hashtags and trends ──

/** Reach a trending tag in your caption adds (once, however many you use). */
export const TREND_REACH = 6;
/** Chance a contact's post picks up one of today's trending tags. */
export const TAG_IN_POST_CHANCE = 0.3;
/** Most tags shown as trending on a day. */
export const TRENDING_SHOWN = 6;

/** "#ClubNight" from "Club Night". */
export function toTag(words: string): string {
	return (
		'#' +
		words
			.replace(/['’]/g, '')
			.replace(/[^A-Za-z0-9 ]/g, ' ')
			.split(/\s+/)
			.filter(Boolean)
			.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
			.join('')
	);
}

/** The hashtags in a caption, as written (lowercased for comparing). */
export function tagsIn(text: string): string[] {
	return [...text.matchAll(/#[A-Za-z0-9_]+/g)].map((m) => m[0].toLowerCase());
}

const NEWS_TAGS = { heatwave: '#Heatwave', strike: '#TransitStrike', rain: '#Rainstorm' } as const;

const WEEKDAY_TAGS: Record<string, string> = {
	monday: '#MondayMood',
	tuesday: '#TuesdayThoughts',
	wednesday: '#HumpDay',
	thursday: '#ThrowbackThursday',
	friday: '#FridayFeeling',
	saturday: '#SaturdayVibes',
	sunday: '#SundayReset'
};

/** Evergreen tags, a couple of which trend on any given day. */
const EVERGREEN_TAGS = ['#OOTD', '#FoodieFinds', '#CityLights', '#NoFilter', '#CoffeeTime', '#GymLife', '#NightOut', '#SelfCare', '#WorkLife', '#Sunset'];

export interface Trend {
	tag: string;
	/** Posts about it in the city today (made up, seeded: just the size of the trend). */
	posts: number;
	/** Why it's trending, in a few words. */
	why: string;
}

/** Events on at any hour of the day, each once. */
function eventsToday(day: number): CityEvent[] {
	const seen = new Map<string, CityEvent>();
	for (let hour = 0; hour < 24; hour++) for (const e of eventsOn(day, hour)) seen.set(e.id, e);
	return [...seen.values()];
}

/**
 * What the city is posting about today, biggest first: the day's news, the
 * events on, the season, the weekday, and a couple of evergreen tags. Seeded
 * on the life and the day, so it's the same all day.
 */
export function trendingTags(gameId: number, day: number, cityName: string): Trend[] {
	const rand = seeded('lens-trends', gameId, day);
	const size = (base: number) => Math.round(base * (0.6 + rand() * 0.8));
	const trends: Trend[] = [];
	const effect = newsEffect(gameId, day);
	if (effect) trends.push({ tag: NEWS_TAGS[effect], posts: size(9000), why: 'In the news today' });
	const holiday = holidayOn(day);
	if (holiday) trends.push({ tag: toTag(holiday.name), posts: size(12000), why: 'Today' });
	for (const event of eventsToday(day)) {
		trends.push({ tag: toTag(event.name), posts: size(2500 * event.crowd), why: `${event.name} at ${getLocation(event.locationId).name}` });
	}
	trends.push({ tag: toTag(`${seasonOf(day).season.label} in ${cityName}`), posts: size(1800), why: 'This season' });
	trends.push({ tag: WEEKDAY_TAGS[weekday(day).id], posts: size(4000), why: weekday(day).label });
	const evergreen = [...EVERGREEN_TAGS];
	for (let i = 0; i < 2 && evergreen.length > 0; i++) {
		const [tag] = evergreen.splice(Math.floor(rand() * evergreen.length), 1);
		trends.push({ tag, posts: size(1500), why: 'Popular' });
	}
	return trends.sort((a, b) => b.posts - a.posts).slice(0, TRENDING_SHOWN);
}

/** A trending tag used in `text` today, if any. */
export function trendIn(text: string, trends: readonly Trend[]): Trend | null {
	const used = new Set(tagsIn(text));
	return trends.find((t) => used.has(t.tag.toLowerCase())) ?? null;
}

// ── Accounts ──

/** "@mara.k" style handle from a name, the same in every life. */
export function handleFor(name: string, id: number | null): string {
	const base = name
		.normalize('NFKD')
		.replace(/[^\w\s.]/g, '')
		.trim()
		.toLowerCase()
		.replace(/\s+/g, '.')
		.slice(0, 20);
	if (id === null) return `@${base || 'me'}`;
	const rand = seeded('lens-handle', id);
	const suffix = rand() < 0.5 ? '' : rand() < 0.5 ? `_${Math.floor(rand() * 90) + 10}` : '.x';
	return `@${base || 'user'}${suffix}`;
}

/** Fewest and most followers a character's account has (seeded per life, log-spread between). */
export const NPC_FOLLOWERS = { min: 120, max: 15000 } as const;
/** Fewest and most accounts a character follows. */
export const NPC_FOLLOWING = { min: 80, max: 900 } as const;

function logBetween(rand: () => number, range: { min: number; max: number }): number {
	return Math.round(Math.exp(Math.log(range.min) + rand() * (Math.log(range.max) - Math.log(range.min))));
}

/** A character's follower and following counts in this life. */
export function accountCounts(gameId: number, characterId: number): { followers: number; following: number } {
	const rand = seeded('lens-account', gameId, characterId);
	return { followers: logBetween(rand, NPC_FOLLOWERS), following: logBetween(rand, NPC_FOLLOWING) };
}

/** Longest bio you can write. */
export const BIO_MAX = 150;

// ── Following strangers ──

/** Accounts suggested on Explore at a time (a fresh set each day). */
export const SUGGESTED_ACCOUNTS = 8;
/** Chance someone you follow follows you back straight away… */
export const FOLLOW_BACK_BASE = 0.2;
/** …plus this per influencer tier you've reached… */
export const FOLLOW_BACK_PER_TIER = 0.12;
/** …and per charisma level. */
export const FOLLOW_BACK_PER_CHARISMA = 0.03;
/** At most this. */
export const FOLLOW_BACK_MAX = 0.85;
/** Each post of yours, someone you follow who doesn't follow you back gets another look: their chance times this. */
export const FOLLOW_BACK_ON_POST = 0.35;

/** Chance a follow is returned, from your influencer tier index (0 = none) and charisma. */
export function followBackChance(tierIndex: number, charisma: number): number {
	return Math.min(FOLLOW_BACK_MAX, FOLLOW_BACK_BASE + tierIndex * FOLLOW_BACK_PER_TIER + charisma * FOLLOW_BACK_PER_CHARISMA);
}

/** Chance per day that someone you follow, who follows you too and isn't in your phone, messages you first. */
export const MUTUAL_MESSAGE_CHANCE_PER_DAY = 0.05;

// ── People reacting to your posts ──

/** Chance someone you know likes a post of yours, before how close you are… */
export const FRIEND_LIKE_CHANCE = 0.35;
/** …plus this per relationship point (contacts.relationship), up to FRIEND_LIKE_MAX. */
export const FRIEND_LIKE_PER_POINT = 0.004;
export const FRIEND_LIKE_MAX = 0.9;
/** Chance a contact who liked it comments too. */
export const FRIEND_COMMENT_CHANCE = 0.3;
/** With this many characters following you, each is half as likely to comment as a contact. */
export const FOLLOWERS_HALF_AS_CHATTY = 20;

/**
 * Chance one of `followers` characters who follow you (and aren't in your
 * phone) comments on a post they liked: less the more there are, so comments
 * level off instead of growing with every one of them.
 */
export const followerCommentChance = (followers: number): number => FRIEND_COMMENT_CHANCE / (1 + followers / FOLLOWERS_HALF_AS_CHATTY);

export function friendLikeChance(relationship: number): number {
	return Math.min(FRIEND_LIKE_MAX, Math.max(0.05, FRIEND_LIKE_CHANCE + relationship * FRIEND_LIKE_PER_POINT));
}

/** Offline comments on your posts, before (or without) the Content LLM. */
export const TEMPLATE_COMMENTS: readonly string[] = [
	'Okay this is a vibe 😍',
	'Wait, I need to go there',
	'Love this!',
	'Looking good 🔥',
	'Why wasn\'t I invited 😤',
	'Big mood.',
	'Save me a seat next time!'
];

// ── Stories ──

/** A contact's posts from the last this many hours show as a story at the top of the feed. */
export const STORY_HOURS = 24;
/** Seconds a story stays up before the next one. */
export const STORY_SECONDS = 5;

// ── Characters among themselves ──

/**
 * Everyone in the library posts, not only the people you follow: their
 * profiles fill up whether you're watching or not. Posts by people outside
 * your feed are sent to the app for this many days back (Explore, tags and
 * their profiles show what's recent).
 */
export const PUBLIC_POST_DAYS = 7;

/** The chance two characters know each other on Lens (follow each other), seeded per life and pair. */
export const NPC_MUTUAL_CHANCE = 0.3;
/** A mutual likes a post at this chance, and comments at the next. */
export const NPC_FRIEND_LIKE_CHANCE = 0.5;
export const NPC_FRIEND_COMMENT_CHANCE = 0.15;

/** Whether two characters follow each other, the same both ways and on every call. */
export function areMutuals(gameId: number, a: number, b: number): boolean {
	if (a === b) return false;
	return seeded('lens-mutual', gameId, Math.min(a, b), Math.max(a, b))() < NPC_MUTUAL_CHANCE;
}

// ── What characters post ──

/**
 * The kind of post a character writes, picked at random per post (by
 * `weight`) so the feed isn't the same "nice coffee at the café" over and
 * over. `line` goes into `content_social_post.txt` as what to write.
 * `photo`: fits a photo caption (a photo of the place around them). `here`:
 * the writer is told where they are and what's on in the city; without it
 * every post ends up about the queue they're standing in. `wild`: the writer
 * is told not to tone it down. `subjects`: one is picked for each post and
 * filled in as `{{subject}}`, or the writer keeps going back to the same few.
 * Posts about other characters aren't here: they come from what happens
 * between them (`drama.ts`).
 */
export interface PostKind {
	id: string;
	weight: number;
	line: string;
	photo: boolean;
	here: boolean;
	wild?: boolean;
	subjects?: readonly string[];
}

/** What a hot take or a picked fight can be about. */
const TAKE_SUBJECTS: readonly string[] = [
	'marriage or weddings',
	'having kids, or other people\'s kids',
	'splitting the bill',
	'staying friends with an ex',
	'going through a partner\'s phone',
	'age gaps',
	'monogamy',
	'cheating and forgiving it',
	'dating someone broke',
	'tipping',
	'working hard, or quitting without notice',
	'bosses',
	'being on time',
	'dogs and the people who own them',
	'cats',
	'the gym and people who go to it',
	'therapy talk',
	'astrology',
	'cutting off family',
	'lending money to friends',
	'birthdays after a certain age',
	'crying in public',
	'showering, laundry or how often people wash things',
	'a food everybody loves',
	'how people eat',
	'coffee or alcohol',
	'travelling and people who talk about it',
	'music everybody pretends to like',
	'films, games or books people call classics',
	'men',
	'women',
	'people who are nice to everyone',
	'honesty, and when lying is fine',
	'revenge',
	'being rich',
	'small talk',
	'texting back',
	'ghosting',
	'living together',
	'sleeping in the same bed',
	'tattoos, clothes or how people dress',
	'getting old',
	'something from their own work or world that outsiders get wrong'
];

/** What an unhinged post can start from. */
const UNHINGED_SUBJECTS: readonly string[] = [
	'an animal they have a problem with',
	'an object at home',
	'an ex',
	'a crush who has no idea',
	'their own body doing something odd',
	'a dream they had and are still mad about',
	'something they ate that they should not have',
	'something they did at 4am',
	'a neighbour they have never spoken to',
	'a grudge that is years old',
	'a purchase nobody could defend',
	'a stranger they have decided is their enemy',
	'a stranger they have decided they will marry',
	'a lie they told that got out of hand',
	'a plan that is clearly a terrible idea',
	'a rule they live by that nobody else has',
	'something they would do for a small amount of money',
	'what they would do if they were in charge',
	'a place they are banned from, or should be',
	'their own funeral',
	'a skill they are sure they have and don\'t',
	'a thing they stole or never gave back',
	'something they believed until far too recently',
	'something they are doing right now instead of what they should be doing'
];

export const POST_KINDS: readonly PostKind[] = [
	{ id: 'update', weight: 2.5, photo: true, here: true, line: 'A life update: something specific that happened to them today (work, money, family, dating, a plan that fell through or came good), the kind of detail only they would have.' },
	{ id: 'hot_take', weight: 3, photo: false, here: false, wild: true, subjects: TAKE_SUBJECTS, line: 'A hot take about {{subject}}: an opinion most of their followers will disagree with, stated like fact. One that starts a fight in the comments, not one everybody secretly shares. No softening, no "but that\'s me".' },
	{ id: 'unhinged', weight: 3, photo: false, here: false, wild: true, subjects: UNHINGED_SUBJECTS, line: 'An unhinged post about {{subject}}: something no sane person would put online, said as if it were perfectly normal. Followers should wonder if they are okay. Strange, specific and with no explanation.' },
	{ id: 'wild_story', weight: 1.5, photo: false, here: false, wild: true, subjects: UNHINGED_SUBJECTS, line: 'Something out of control they did, to do with {{subject}}: they made it much worse than it had to be, and are not sorry. Tell what they did, not how it felt.' },
	{ id: 'fight', weight: 1, photo: false, here: false, wild: true, subjects: TAKE_SUBJECTS, line: 'Picking a fight with everyone who disagrees with them about {{subject}}: they go straight at those people and dare them to answer.' },
	{ id: 'theory', weight: 1, photo: false, here: false, wild: true, line: 'A theory they fully believe and nobody else does: something ordinary that is secretly a lie, a scam or a plot, with their terrible proof. Harmless and silly, never a real conspiracy theory or real people.' },
	{ id: 'rant', weight: 1.5, photo: false, here: true, line: 'A rant: properly annoyed about something specific (a customer, a coworker, prices, a neighbour, something they bought), and far angrier than it deserves.' },
	{ id: 'joke', weight: 2, photo: true, here: true, line: 'A joke or shitpost: something dumb or funny that happened or that they thought of, told plainly, or a self-roast.' },
	{ id: 'vague', weight: 1, photo: false, here: false, line: 'A vague-post: annoyed or hurt about someone or something without saying who or what, so followers have to wonder.' },
	{ id: 'thirst', weight: 1, photo: false, here: false, line: 'A thirst trap caption: feeling themselves, how good they look today or tonight, confident and flirty, fishing for compliments (suggestive at most, never explicit).' },
	{ id: 'question', weight: 1, photo: false, here: false, line: 'A question to their followers: asks for opinions or advice on something real in their life that they are clearly handling badly, or a would-you-rather with no good answer.' },
	{ id: 'brag', weight: 1, photo: true, here: true, line: 'A humblebrag or a flex: a small win they want everyone to know about, pretending to be modest or not pretending at all.' },
	{ id: 'confession', weight: 1.5, photo: false, here: false, wild: true, line: 'An overshare: a far too honest confession they will regret in the morning, about something people normally keep to themselves.' },
	{ id: 'city', weight: 1, photo: true, here: true, line: 'Their reaction to what is going on in the city today (the news, the weather, an event on), with an opinion about it.' },
	{ id: 'place', weight: 0.5, photo: true, here: true, line: 'What is happening around them right here, right now: something they saw or overheard, with their take on it.' }
];

/** What to write, with one of the kind's subjects picked. */
export function postKindLine(kind: PostKind, roll: number = Math.random()): string {
	const subject = kind.subjects?.[Math.floor(roll * kind.subjects.length)] ?? '';
	return kind.line.replace(/\{\{subject\}\}/g, () => subject);
}

/** How long a character's post is, one picked for each: left to itself, the writer makes them all alike. */
export const POST_LENGTHS: readonly string[] = [
	'very short, under 8 words.',
	'one short sentence.',
	'one short sentence.',
	'one or two plain sentences.',
	'two or three short sentences, telling what happened.'
];

/** What a character's comment does, one picked for each, for the same reason. */
export const COMMENT_SHAPES: readonly string[] = [
	'a quick reaction, 1 to 4 words.',
	'a specific question about one detail.',
	'a disagreement with an actual reason, not a speech.',
	'a tease that picks on the specific thing they did.',
	'something short and revealing it reminds them of, not "same" or "relatable".',
	'an amused double-take at one detail, or deliberately reading it the wrong way.',
	'one blunt, opinionated sentence with a specific point.'
];

/** Pick a post kind: photo posts only from the ones that fit a photo. */
export function pickPostKind(photo: boolean, roll: number = Math.random()): PostKind {
	const pool = POST_KINDS.filter((k) => !photo || k.photo);
	const total = pool.reduce((sum, k) => sum + k.weight, 0);
	let at = roll * total;
	for (const kind of pool) {
		at -= kind.weight;
		if (at < 0) return kind;
	}
	return pool[pool.length - 1];
}

/** Earlier posts of theirs shown to the writer, so a character doesn't repeat themselves. */
export const RECENT_POSTS_SHOWN = 4;

// ── Growth over time ──

/**
 * A post of yours doesn't land all at once: its likes and new followers come
 * in over the hours after it, fast at first and tailing off, half of them in
 * this many game minutes. Likes and comments from people you know, and
 * follow-backs, arrive on the same curve.
 */
export const POST_GROWTH_HALF_LIFE = 180;

/** The same for the poster answering your comment, which is quicker: half of them within this many game minutes. */
export const REPLY_HALF_LIFE = 30;

/** Share of a post's eventual likes and followers that has come in `minutes` after posting. */
export function growthShare(minutes: number): number {
	return minutes <= 0 ? 0 : 1 - Math.pow(0.5, minutes / POST_GROWTH_HALF_LIFE);
}

/** How many minutes after a post (or a follow) one person gets round to it, on the same curve; `random` in [0, 1). */
export function reactionDelay(random: number, halfLife: number = POST_GROWTH_HALF_LIFE): number {
	return Math.max(1, Math.round(-halfLife * Math.log2(1 - random)));
}

// ── Notifications ──

export type LensNoticeKind = 'like' | 'comment' | 'reply' | 'follow';

export interface LensNotice {
	kind: LensNoticeKind;
	characterId: number;
	name: string;
	image: string | null;
	/** The post it's about, if any. */
	postId: number | null;
	/** What they wrote (comments and replies). */
	text: string | null;
	day: number;
	hour: number;
	minute: number;
}

/** Comparable game time (minutes since day 1). */
export function stamp(day: number, hour: number, minute: number): number {
	return ((day - 1) * 24 + hour) * 60 + minute;
}

/**
 * Tries the Content LLM gets at writing a character's post or comment before
 * it's dropped (they stay hidden while it writes).
 */
export const WRITE_TRIES = 2;
