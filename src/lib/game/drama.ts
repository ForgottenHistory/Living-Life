/**
 * What characters get up to among themselves while you live your life: they
 * fall out, make up, become friends or rivals. Pure data and helpers shared by
 * client and server; `dramaService` makes it happen, `tieService` reads it.
 *
 * Each pair that has had something happen between them has a score from -100
 * (sworn enemies) to 100 (best friends). An incident moves it. Incident ids
 * are stored: rewording one is free, changing its id strands the row.
 */
import { MINUTES_PER_DAY, MINUTES_PER_HOUR } from './clock';
import { POSTING_HOURS } from './apps';

// ── Tunables ──

/** Days from one incident (anywhere in the city) to the next. */
export const DRAMA_GAP_DAYS: readonly [number, number] = [0.3, 0.8];
/** The first run looks back this many days, so the city already has something going on. */
export const DRAMA_BACKLOG_DAYS = 2;
/** Chance the next incident carries on between two people who already have history. */
export const DRAMA_CONTINUE_CHANCE = 0.65;
/** How much likelier someone you know (contact, coworker, followed on Lens) is to be in it than anyone else. */
export const DRAMA_KNOWN_WEIGHT = 4;
/**
 * Days people keep talking about an incident (Explore, the news app, overheard).
 * Nothing new happens between the same two until then.
 */
export const DRAMA_TALK_DAYS = 3;
/** Chance an incident ends up on Lens as a post by one of them… */
export const DRAMA_POST_CHANCE = 0.75;
/** …that the other answers under it… */
export const DRAMA_ANSWER_CHANCE = 0.8;
/** …and that the poster answers back. */
export const DRAMA_ANSWER_BACK_CHANCE = 0.6;
/** Chance a rival leaves a dig under any post of theirs. */
export const RIVAL_COMMENT_CHANCE = 0.2;
/** Chance there's talk to overhear at a public place, per place and part of the day. */
export const OVERHEARD_CHANCE = 0.5;

// ── How two characters stand ──

export const TIE_MAX = 100;

export type TieLevelId = 'enemies' | 'rivals' | 'none' | 'friends' | 'best';

export interface TieLevel {
	id: TieLevelId;
	/** From this score up. */
	from: number;
	label: string;
	/** "Mara and Kai …" as word gets around that it's come to this. */
	news: string;
}

/** Lowest first. */
export const TIE_LEVELS: readonly TieLevel[] = [
	{ id: 'enemies', from: -TIE_MAX, label: 'Sworn enemies', news: "can't be in the same room anymore" },
	{ id: 'rivals', from: -59, label: 'Rivals', news: 'are rivals now' },
	{ id: 'none', from: -24, label: 'Acquaintances', news: 'are neither friends nor enemies these days' },
	{ id: 'friends', from: 25, label: 'Friends', news: 'are friends now' },
	{ id: 'best', from: 60, label: 'Best friends', news: 'are inseparable these days' }
];

export function tieLevel(score: number): TieLevel {
	return TIE_LEVELS.findLast((l) => score >= l.from) ?? TIE_LEVELS[0];
}

export const isFriendly = (id: TieLevelId) => id === 'friends' || id === 'best';
export const isHostile = (id: TieLevelId) => id === 'rivals' || id === 'enemies';

export function clampTie(score: number): number {
	return Math.max(-TIE_MAX, Math.min(TIE_MAX, score));
}

// ── Incidents ──

export type DramaTone = 'beef' | 'love' | 'truce';

export interface Incident {
	id: string;
	/** Happens between two people whose score is in this range. */
	from: number;
	to: number;
	/** What it does to the score. */
	change: number;
	tone: DramaTone;
	/** What happened, as people tell it: `{a}` did it, `{b}` is the other, `{place}` a public place that's open. */
	text: string;
}

const NEUTRAL = { from: -24, to: 24 } as const;
const FRIENDLY = { from: 25, to: TIE_MAX } as const;
const HOSTILE = { from: -TIE_MAX, to: -25 } as const;

export const INCIDENTS: readonly Incident[] = [
	// Two people who hardly know each other
	{ id: 'queue', ...NEUTRAL, change: -20, tone: 'beef', text: '{a} cut in front of {b} in the queue at {place}, and it turned into a whole argument.' },
	{ id: 'drink', ...NEUTRAL, change: -25, tone: 'beef', text: '{a} spilled a drink all over {b} at {place} and walked off without a word.' },
	{ id: 'review', ...NEUTRAL, change: -20, tone: 'beef', text: '{a} told half of {place} that {b} has terrible taste, with {b} sitting right there.' },
	{ id: 'seat', ...NEUTRAL, change: -15, tone: 'beef', text: '{a} took the seat {b} was saving at {place} and refused to move.' },
	{ id: 'copied', ...NEUTRAL, change: -25, tone: 'beef', text: '{b} turned up at {place} in the exact same outfit as {a}, and {a} is calling it theft.' },
	{ id: 'laugh', ...NEUTRAL, change: 25, tone: 'love', text: '{a} and {b} got talking at {place} and were laughing so loudly that people turned around.' },
	{ id: 'rescue', ...NEUTRAL, change: 30, tone: 'love', text: '{b} was short on cash at {place}, and {a} stepped in and covered it.' },
	{ id: 'taste', ...NEUTRAL, change: 25, tone: 'love', text: '{a} and {b} found out at {place} that they are obsessed with the same terrible TV show.' },
	{ id: 'team', ...NEUTRAL, change: 25, tone: 'love', text: '{a} and {b} teamed up to complain about the music at {place}, and actually got it changed.' },

	// Friends
	{ id: 'daytrip', ...FRIENDLY, change: 15, tone: 'love', text: '{a} and {b} spent half the day together at {place} and closed it out with an inside joke nobody else gets.' },
	{ id: 'defended', ...FRIENDLY, change: 20, tone: 'love', text: 'Somebody was talking badly about {b} at {place}, and {a} shut it down on the spot.' },
	{ id: 'surprise', ...FRIENDLY, change: 20, tone: 'love', text: '{a} surprised {b} at {place} with a cake, for no reason at all.' },
	{ id: 'karaoke', ...FRIENDLY, change: 15, tone: 'love', text: '{a} and {b} did an unrequested duet at {place}. There is video.' },
	{ id: 'secret', ...FRIENDLY, change: -45, tone: 'beef', text: "{a} let {b}'s secret slip in front of everyone at {place}, and now they aren't speaking." },
	{ id: 'uninvited', ...FRIENDLY, change: -35, tone: 'beef', text: '{a} found out {b} had people over at {place} and "forgot" to mention it.' },
	{ id: 'money', ...FRIENDLY, change: -40, tone: 'beef', text: '{a} asked {b} at {place} about the money {b} borrowed ages ago, and it got ugly fast.' },

	// Rivals
	{ id: 'shouting', ...HOSTILE, change: -20, tone: 'beef', text: '{a} and {b} got into a shouting match at {place}, and both of them were asked to leave.' },
	{ id: 'impression', ...HOSTILE, change: -15, tone: 'beef', text: '{a} did an impression of {b} at {place}. It was cruel, and very accurate, and {b} walked in halfway through.' },
	{ id: 'rumour', ...HOSTILE, change: -20, tone: 'beef', text: '{a} has been going round {place} telling people that {b} fakes everything on Lens.' },
	{ id: 'contest', ...HOSTILE, change: -10, tone: 'beef', text: '{a} beat {b} in a very petty arm wrestling match at {place} and will not stop bringing it up.' },
	{ id: 'parking', ...HOSTILE, change: -15, tone: 'beef', text: '{a} blocked {b} in outside {place} and took a very slow coffee before moving.' },
	{ id: 'round', ...HOSTILE, change: 45, tone: 'truce', text: '{a} bought {b} a drink at {place}, and the two of them finally talked it out.' },
	{ id: 'stranded', ...HOSTILE, change: 50, tone: 'truce', text: '{a} and {b} got stuck at {place} together for an hour and came out of it on speaking terms.' },
	{ id: 'sorry', ...HOSTILE, change: 45, tone: 'truce', text: '{a} walked up to {b} at {place} and actually apologised. {b} is still in shock.' }
];

export function getIncident(id: string): Incident | null {
	return INCIDENTS.find((i) => i.id === id) ?? null;
}

/** Fill `{a}`, `{b}` and `{place}` in an incident's text. */
export function fillIncident(text: string, values: { a: string; b: string; place: string }): string {
	return text.replace(/\{(a|b|place)\}/g, (_all, key: 'a' | 'b' | 'place') => values[key]);
}

/**
 * One of the incidents that can happen between two people at `score`, out of
 * the half that came up longest ago (or never) in this life. `had`: the ids
 * so far, oldest first.
 */
export function pickIncident(score: number, had: readonly string[], random: () => number = Math.random): Incident {
	const suits = INCIDENTS.filter((i) => score >= i.from && score <= i.to)
		.map((incident) => ({ incident, last: had.lastIndexOf(incident.id), order: random() }))
		.sort((a, b) => a.last - b.last || a.order - b.order);
	return suits[Math.floor(random() * Math.ceil(suits.length / 2))].incident;
}

/** When something happens around `minutes` (since day 1 00:00): small hours move to the morning. */
export function wakingHours(minutes: number): number {
	const opens = POSTING_HOURS.from * MINUTES_PER_HOUR;
	return minutes % MINUTES_PER_DAY < opens ? minutes + opens : minutes;
}

/** What the writer is told a post about an incident is (`kind` in content_social_post.txt). */
export const DRAMA_POST_LINES: Record<DramaTone, string> = {
	beef: "Beef: a petty, dramatic callout aimed at {{other}}, by name, about what just happened. {{char}}'s side of it, exaggerated, shady and funny, not hateful.",
	love: 'About {{other}}, by name, and what just happened: an affectionate shout-out, a roast between friends or an inside joke, whatever fits {{char}}.',
	truce: 'Burying the hatchet with {{other}}, by name, after what just happened: grudging, a bit embarrassed about all the beef before it, still funny.'
};

// ── Around town ──

/** How talk you overhear starts. */
export const OVERHEARD_LEADS: readonly string[] = [
	'Did you hear?',
	"You didn't get this from me.",
	'Okay, so.',
	"I'm not one to gossip, but listen.",
	'No, wait, it gets better.',
	'Everyone is talking about it.'
];

/** An incident as the pages show it. */
export interface DramaItem {
	id: number;
	/** Who did it, and the other one. */
	characterId: number;
	otherId: number;
	name: string;
	otherName: string;
	tone: DramaTone;
	text: string;
	locationId: string;
	/** The Lens post about it, if there is one. */
	postId: number | null;
	day: number;
	hour: number;
	minute: number;
}
