/**
 * The office, played: a shift at Pemberton Lisk an hour at a time. Each hour
 * you pick what to do from your desk (the in-tray, your project, the break
 * room, somebody else's drawers), things happen to you, and every few days you
 * pitch a project to three people in the glass room. Shared by client and
 * server, pure; `officeService` keeps the state and spends the time.
 *
 * What each person at a meeting likes is hidden: worked out from the life
 * (`tasteOf`), **never sent to the client** until you've learned it, in the
 * break room, from their drawers, or by watching their face in a meeting.
 *
 * The staff are roles filled from the library (`STAFF`); texts name them by role
 * id, filled in by `fillOffice`.
 *
 * Staff, project and find ids are stored; a new one is only data.
 */
import { MINUTES_PER_HOUR } from './clock';
import { isWorkday, jobAtRank, getCareer } from './jobs';
import { seeded } from './news';
import type { SkillId } from './skills';
import type { Paper } from './officePapers';

export const OFFICE_ID = 'office';
export const OFFICE_CAREER = 'office-clerk';
export const OFFICE_FIRM = 'Pemberton Lisk';

const pick = <T,>(rng: () => number, list: readonly T[]): T => list[Math.floor(rng() * list.length)];
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));

// ── Tunables ──

/** Focus a day starts with, less a share of how tired you turn up. */
export const FOCUS_START = 95;
export const FOCUS_FATIGUE_SHARE = 0.4;
/** How the floor feels about you, 0-100, on your first day. */
export const TEAM_START = 30;
/** People forget: each day that share of the way back to where you began. */
export const TEAM_FADE = 0.12;
/** An action runs to the next full hour, or the one after when that's closer than this. */
export const SHORTEST_ACTION = 30;
/** Chance that something happens at the top of an hour, and the most in one day. */
export const EVENT_CHANCE = 0.5;
export const EVENTS_PER_DAY = 3;

/** Focus each thing costs (negative) or gives back. */
export const FOCUS = { tray: -16, project: -20, delegate: 0, breakroom: 20, slack: 42, snoop: -8, lunch: 28, meeting: -20 } as const;

/** Performance for a perfect tray; good work seen by the boss counts for more. */
export const TRAY_STANDING = 2;
export const SEEN_FACTOR = 1.5;
/** Logic experience for a perfect tray, on top of the shift's own. */
export const TRAY_XP = 10;
/** Performance for an hour on the project. */
export const PROJECT_STANDING = 0.3;
/** What being caught costs. */
export const CAUGHT_STANDING = -4;
export const CAUGHT_TEAM = -6;
/** Chance per claim you were paid to pass that Accounts notices, and what that costs. */
export const AUDIT_CHANCE = 0.15;
export const AUDIT_STANDING = -8;
/** Rank from which you can hand project work to your team, and what it costs you with them. */
export const DELEGATE_RANK = 3;
export const DELEGATE_TEAM = -7;

/** The canteen. */
export const LUNCH_PRICE = 8;
export const LUNCH_FROM = 11;
export const LUNCH_UNTIL = 15;

/** Days a tip from upstairs looks ahead, and days before there's another. */
export const TIP_LOOKAHEAD_DAYS = 2;
export const TIP_GAP_DAYS = 3;
/** The share price of the firm upstairs. */
export const TIP_TICKER = 'SPIR';
/** For how many days people still talk about what you did at work. */
export const OFFICE_TALK_DAYS = 5;

// ── The people ──

export type StaffId = 'voss' | 'trent' | 'dolores' | 'gil' | 'imogen' | 'basil';

/** The words that go with someone, in the order texts write them: `{voss:she|he|they}`. */
export const PRONOUNS = ['she', 'he', 'they'] as const;
export type Pronoun = (typeof PRONOUNS)[number];

/** Whoever has a role in this life. */
export interface OfficePerson {
	name: string;
	/** What people call them. */
	short: string;
	they: Pronoun;
}

/**
 * A role on the floor. Library characters fill them (`officeCast.ts` on the
 * server); the name here is only for a library too small to go round.
 */
export interface Staff extends OfficePerson {
	id: StaffId;
	role: string;
	blurb: string;
	/** The role in a character's scenario, after "is ". */
	scenario: string;
}

export type OfficeCast = Partial<Record<StaffId, OfficePerson>>;

export const STAFF: readonly Staff[] = [
	{ id: 'voss', name: 'Marian Voss', short: 'Voss', they: 'she', role: 'Your boss', blurb: 'Runs the floor. Can hear a browser tab being closed.', scenario: "{user}'s boss, and runs their floor" },
	{ id: 'trent', name: 'Trent Calloway', short: 'Trent', they: 'he', role: 'Sales', blurb: 'Wants your desk, because it is nearer the window.', scenario: "in Sales, on {user}'s floor, and after {user}'s desk because it's nearer the window" },
	{ id: 'dolores', name: 'Dolores Finch', short: 'Dolores', they: 'she', role: 'Accounts', blurb: 'Knows where the money went.', scenario: "in Accounts, on {user}'s floor, and checks the expense claims {user} passes" },
	{ id: 'gil', name: 'Gil', short: 'Gil', they: 'he', role: 'IT', blurb: 'Lives in the basement with the servers. Prefers the servers.', scenario: 'in IT, down in the basement with the servers' },
	{ id: 'imogen', name: 'Imogen Hart', short: 'Imogen', they: 'she', role: 'HR', blurb: 'Smiles with all of {imogen:her|his|their} teeth. Writes things down.', scenario: "in HR, on {user}'s floor" },
	{ id: 'basil', name: 'Basil', short: 'Basil', they: 'he', role: 'Unclear', blurb: 'Nobody knows what {basil} does. It is too late to ask.', scenario: "on {user}'s floor, though nobody there knows what {char} actually does and it's too late to ask" }
];

/** Titles and the like: no use on their own as what to call somebody. */
const NOT_A_NAME = /^(the|a|an|mr|mrs|ms|miss|dr|sir|lady|lord|madam|captain|professor|prof|sister|father|mother|aunt|uncle|king|queen|princess|prince)\.?$/i;

/** What people at work call them: their first name, or all of it when that wouldn't be a name. */
export function shortName(name: string): string {
	// "Privaty: Unkind Maid"
	const full = name.split(/\s*[:(|,]/)[0].trim() || name.trim();
	const first = full.split(/\s+/)[0];
	const initials = first.length < 3 || first === first.toUpperCase();
	return initials || NOT_A_NAME.test(first) ? full : first;
}

/** She, he or they, going by how their own description talks about them. */
export function pronounOf(description: string): Pronoun {
	const count = (words: RegExp) => description.match(words)?.length ?? 0;
	const she = count(/\b(she|her|hers|herself)\b/gi);
	const he = count(/\b(he|him|his|himself)\b/gi);
	return she > he * 2 ? 'she' : he > she * 2 ? 'he' : 'they';
}

export function getStaff(id: string): Staff | null {
	return STAFF.find((s) => s.id === id) ?? null;
}

// ── Where the boss is ──

export type BossSpot = 'floor' | 'office' | 'away';

export const BOSS_SPOTS: Record<BossSpot, { label: string; lines: readonly string[]; caught: number }> = {
	floor: {
		label: 'On the floor',
		caught: 0.6,
		lines: ['{voss} is doing the rounds with a mug that says NO.', '{voss} is reading over somebody\'s shoulder, two desks down.', '{voss} is standing in the middle of the floor. Just standing.']
	},
	office: {
		label: 'In {voss:her|his|their} office',
		caught: 0.22,
		lines: ['{voss} is in {voss:her|his|their} office with the door open.', '{voss} is on the phone behind the glass, facing this way.', '{voss} is at {voss:her|his|their} desk, signing things without reading them.']
	},
	away: {
		label: 'Off the floor',
		caught: 0.04,
		lines: ['{voss} is upstairs at a meeting about meetings.', '{voss} has gone out. The coat has gone too.', '{voss} is in the glass room with the blinds down.']
	}
};

/** Where the boss is this hour, and the line that says so. The same however often it's asked. */
export function bossAt(gameId: number, day: number, hour: number): { spot: BossSpot; line: string } {
	const rng = seeded(gameId, 'office-boss', day, hour);
	const r = rng();
	const spot: BossSpot = r < 0.35 ? 'floor' : r < 0.72 ? 'office' : 'away';
	return { spot, line: pick(rng, BOSS_SPOTS[spot].lines) };
}

/** Chance of being caught at something you shouldn't be doing. A bed in the cupboard halves it for a nap. */
export function caughtChance(spot: BossSpot, hidden = false): number {
	return BOSS_SPOTS[spot].caught * (hidden ? 0.4 : 1);
}

// ── Projects ──

export interface ProjectKind {
	id: string;
	name: string;
	client: string;
	brief: string;
	minRank: number;
}

export const PROJECTS: readonly ProjectKind[] = [
	{ id: 'yoghurt', name: 'The yoghurt account', client: 'Brightmoo Dairies', brief: 'They want people to feel something about yoghurt. They won\'t say what.', minRank: 0 },
	{ id: 'stairs', name: 'The stairs report', client: 'The building', brief: 'Nobody is using the stairs. Find out why, in forty slides.', minRank: 0 },
	{ id: 'parking', name: 'The car park plan', client: 'Facilities', brief: 'There are thirty spaces and forty-one people who were promised one.', minRank: 0 },
	{ id: 'ducks', name: 'The duck census', client: 'City Parks', brief: 'The city needs its ducks counted and, ideally, explained.', minRank: 0 },
	{ id: 'umbrella', name: 'Umbrellas by the hour', client: 'Dry Spell Ltd', brief: 'Umbrella rental. They have eleven thousand umbrellas and no plan.', minRank: 0 },
	{ id: 'merger', name: 'The biscuit merger', client: 'Crumb & Sons', brief: 'Two biscuit families who have not spoken since 1988 would like to be one company.', minRank: 1 },
	{ id: 'app', name: 'An app for spoons', client: 'Spoonly', brief: 'It connects to the spoon. They have raised nine million.', minRank: 1 },
	{ id: 'rebrand', name: 'The funeral home rebrand', client: 'Grieves & Partners', brief: 'They would like to seem "more fun, but not fun".', minRank: 1 },
	{ id: 'airport', name: 'The other airport', client: 'The city', brief: 'There is a second airport. It has been finished for six years. Nobody was told.', minRank: 2 },
	{ id: 'statue', name: 'The mayor\'s statue', client: 'City Hall', brief: 'It must be bigger than the last mayor\'s statue, and look like it was somebody else\'s idea.', minRank: 2 },
	{ id: 'yacht', name: 'The yacht question', client: 'A Mr Smith', brief: 'He needs a boat to be a consultancy by Friday.', minRank: 3 },
	{ id: 'moon', name: 'Moon frontage', client: 'Lunar Lettings', brief: 'They are selling plots on the moon and want to talk about parking.', minRank: 3 },
	{ id: 'board', name: 'The future of the firm', client: 'The board', brief: 'The board would like to know what the company does. So would you.', minRank: 4 }
];

/** A project you're on. */
export interface Project {
	id: string;
	/** Seeds the client's taste, so the same project twice isn't the same client twice. */
	seed: number;
	/** Points of work done, out of `projectNeed`. */
	done: number;
	/** The rank you had when it was handed to you: its size and its bonus. */
	rank: number;
	/** The day it has to be pitched by the end of. */
	dueDay: number;
}

/** Workdays from being handed a project to the day it's due. */
export const PROJECT_WORKDAYS = 3;
/** Prepared at least this much, you may pitch before the day it's due. */
export const PITCH_FROM = 50;
/** Performance for never pitching it at all. */
export const PROJECT_MISSED_STANDING = -8;

export function getProject(id: string): ProjectKind {
	return PROJECTS.find((p) => p.id === id) ?? PROJECTS[0];
}

/** The work in a project: more the higher you've climbed. */
export function projectNeed(rank: number): number {
	return 135 + rank * 28;
}

/** Prepared, 0-100. */
export function prepared(project: Project): number {
	return Math.min(100, Math.round((project.done / projectNeed(project.rank)) * 100));
}

/** Work an hour at the desk gets done: logic, and how much focus you have left. */
export function projectWork(logic: number, focus: number): number {
	return (17 + logic * 2) * (0.5 + focus / 200);
}

/** The next project, not one of the last few. */
export function newProject(rank: number, day: number, recent: readonly string[], rng: () => number): Project {
	const fits = PROJECTS.filter((p) => p.minRank <= rank);
	const fresh = fits.filter((p) => !recent.includes(p.id));
	const job = jobAtRank(getCareer(OFFICE_CAREER)!, rank);
	let dueDay = day;
	for (let left = PROJECT_WORKDAYS; left > 0; ) {
		dueDay++;
		if (isWorkday(job, dueDay)) left--;
	}
	return { id: pick(rng, fresh.length > 0 ? fresh : fits).id, seed: Math.floor(rng() * 1e9), done: 0, rank, dueDay };
}

// ── The meeting ──

export type Approach = 'numbers' | 'vision' | 'charm' | 'flatter' | 'blunt';

export const APPROACHES: readonly { id: Approach; label: string; blurb: string; likes: string; skill: SkillId; asks: readonly string[] }[] = [
	{
		id: 'numbers', label: 'Show the numbers', blurb: 'Slide 14. The graph goes up.', likes: 'hard numbers', skill: 'logic',
		asks: ['"And what does that come to, exactly?"', '"Is there a table? I was told there would be a table."', '"Compared to last year?"']
	},
	{
		id: 'vision', label: 'Paint the big picture', blurb: 'Say "imagine". Pause. Say it again.', likes: 'the big picture', skill: 'creativity',
		asks: ['"I suppose what I\'m asking is, what is it all for?"', '"Where does this leave us in ten years?"', '"It\'s a bit small, isn\'t it? As an idea."']
	},
	{
		id: 'charm', label: 'Make them laugh', blurb: 'The one about the stapler.', likes: 'a good joke', skill: 'charisma',
		asks: ['"God, it\'s been a long day."', 'They are drawing a small, sad horse in the margin.', '"Is there any chance this is the last meeting?"']
	},
	{
		id: 'flatter', label: 'Say it was their idea', blurb: 'As they themselves once put it.', likes: 'being given the credit', skill: 'charisma',
		asks: ['"I suggested something like this in 2009. Nobody remembers."', '"Who\'s presenting this upstairs? Just out of interest."', '"I\'d have done it differently, but then I\'ve done it before."']
	},
	{
		id: 'blunt', label: 'Give it to them straight', blurb: 'It has two problems. Here they are.', likes: 'straight talk', skill: 'logic',
		asks: ['"What\'s wrong with it? There\'s always something."', '"You\'re being very careful with your words."', '"Would you put your own money in this?"']
	}
];

export function getApproach(id: Approach) {
	return APPROACHES.find((a) => a.id === id)!;
}

export function isApproach(v: unknown): v is Approach {
	return APPROACHES.some((a) => a.id === v);
}

export interface Taste {
	loves: Approach;
	hates: Approach;
}

/** What somebody likes to hear in a meeting. Staff never change; a client is new each project. Server only. */
export function tasteOf(gameId: number, who: string): Taste {
	const rng = seeded(gameId, 'office-taste', who);
	const loves = pick(rng, APPROACHES).id;
	return { loves, hates: pick(rng, APPROACHES.filter((a) => a.id !== loves)).id };
}

export const clientKey = (project: Project) => `client:${project.seed}`;

/** What you've learned of somebody's taste. */
export type Known = Record<string, Partial<Taste>>;

export const MEETING_ROUNDS = 5;
/** Support from which they vote for you: harder to please the bigger the project. */
export const VOTE_AT = 60;
export const VOTE_AT_PER_RANK = 3;
export const SUPPORT_START = 12;
export const SUPPORT_PREP = 0.2;
export const SUPPORT_TEAM = 0.1;
export const SWAY = { loves: 15, neutral: 5, hates: -11 } as const;
/** The one who asked is listening hardest. */
export const ASKER_FACTOR = 1.7;
/** Saying the same thing twice running. */
export const REPEAT_FACTOR = 0.3;
/** Bringing up something you know about them. */
export const LEAN_SUPPORT = 55;
/** How often what they ask gives away what they love. */
const HONEST_ASK = 0.75;

export interface Seat {
	/** A staff id, or 'client'. */
	id: string;
	name: string;
	/** Key for tasteOf and Known. */
	key: string;
	support: number;
	/** How the last thing you said went down. */
	last: number;
}

export interface Meeting {
	seats: Seat[];
	round: number;
	/** Support from which they vote for you. */
	voteAt: number;
	/** Index of who's asking this round, and what they say. */
	asker: number;
	ask: string;
	lastApproach: Approach | null;
	said: string | null;
	/** Votes for, once it's over. */
	votes: number | null;
}

function ask(gameId: number, meeting: Meeting, rng: () => number): Meeting {
	// Whoever's least convinced speaks up more often than not
	const order = meeting.seats.map((s, i) => ({ i, support: s.support })).sort((a, b) => a.support - b.support);
	let asker = rng() < 0.6 ? order[0].i : Math.floor(rng() * meeting.seats.length);
	if (asker === meeting.asker) asker = order.find((o) => o.i !== asker)!.i;
	const taste = tasteOf(gameId, meeting.seats[asker].key);
	const wants = rng() < HONEST_ASK ? taste.loves : pick(rng, APPROACHES.filter((a) => a.id !== taste.loves && a.id !== taste.hates)).id;
	return { ...meeting, asker, ask: pick(rng, getApproach(wants).asks) };
}

/** Into the glass room: the client and two from the floor. */
export function startMeeting(gameId: number, project: Project, team: number, rng: () => number, cast: OfficeCast = {}): Meeting {
	const kind = getProject(project.id);
	const staff = [...STAFF].map((s) => ({ s, at: rng() })).sort((a, b) => a.at - b.at).slice(0, 2).map((x) => x.s);
	const base = SUPPORT_START + prepared(project) * SUPPORT_PREP;
	const seats: Seat[] = [
		...staff.map((s) => ({ id: s.id as string, name: cast[s.id]?.name ?? s.name, key: s.id as string, support: Math.round(base + team * SUPPORT_TEAM), last: 0 })),
		{ id: 'client', name: kind.client, key: clientKey(project), support: Math.round(base), last: 0 }
	];
	return ask(gameId, { seats, round: 1, voteAt: VOTE_AT + project.rank * VOTE_AT_PER_RANK, asker: -1, ask: '', lastApproach: null, said: null, votes: null }, rng);
}

function nextRound(gameId: number, meeting: Meeting, rng: () => number): Meeting {
	if (meeting.round >= MEETING_ROUNDS) return { ...meeting, votes: meeting.seats.filter((s) => s.support >= meeting.voteAt).length };
	return ask(gameId, { ...meeting, round: meeting.round + 1 }, rng);
}

/** Answer the room. `level` is your level in the approach's skill. */
export function sayInMeeting(gameId: number, meeting: Meeting, approach: Approach, level: number, rng: () => number): { meeting: Meeting; learned: Known } {
	const learned: Known = {};
	const repeat = meeting.lastApproach === approach;
	const seats = meeting.seats.map((seat, i) => {
		const taste = tasteOf(gameId, seat.key);
		const how = taste.loves === approach ? 'loves' : taste.hates === approach ? 'hates' : 'neutral';
		let sway: number = SWAY[how];
		if (sway > 0) sway *= (0.85 + level * 0.05) * (repeat ? REPEAT_FACTOR : 1);
		if (i === meeting.asker) sway *= ASKER_FACTOR;
		sway = Math.round(sway * (0.85 + rng() * 0.3));
		if (how !== 'neutral') learned[seat.key] = { [how]: approach };
		return { ...seat, last: sway, support: clamp(seat.support + sway) };
	});
	const said = repeat ? 'You say it again, slightly louder.' : getApproach(approach).blurb;
	return { meeting: nextRound(gameId, { ...meeting, seats, said, lastApproach: approach }, rng), learned };
}

/** Mention, pleasantly, what you know about one of them. */
export function leanOn(gameId: number, meeting: Meeting, seatId: string, rng: () => number): Meeting {
	const seats = meeting.seats.map((s) => (s.id === seatId ? { ...s, last: LEAN_SUPPORT, support: clamp(s.support + LEAN_SUPPORT) } : { ...s, last: 0 }));
	const name = meeting.seats.find((s) => s.id === seatId)?.name ?? 'They';
	return nextRound(gameId, { ...meeting, seats, lastApproach: null, said: `You mention something in passing. ${name} stops writing, and begins to nod.` }, rng);
}

/** What a vote comes to: the bonus in hours of pay, performance, and how the floor feels. */
export function meetingOutcome(votes: number): { won: boolean; title: string; bonusHours: number; standing: number; team: number; xp: number } {
	if (votes >= 3) return { won: true, title: 'All of them', bonusHours: 12, standing: 6, team: 6, xp: 20 };
	if (votes === 2) return { won: true, title: 'It goes through', bonusHours: 7, standing: 4, team: 2, xp: 14 };
	return { won: false, title: votes === 1 ? 'One vote' : 'Nobody', bonusHours: 0, standing: -6, team: -2, xp: 8 };
}

// ── What's in other people's drawers ──

export interface Find {
	id: string;
	about: StaffId;
	text: string;
}

export const FINDS: readonly Find[] = [
	{ id: 'voss-karaoke', about: 'voss', text: 'A trophy: REGIONAL KARAOKE, THIRD PLACE. There is a photo. There is a cape.' },
	{ id: 'voss-cv', about: 'voss', text: '{voss}\'s CV, printed yesterday. Under "current employer" it says "for now".' },
	{ id: 'voss-novel', about: 'voss', text: 'Four hundred pages of a romance novel set in an office. You are in it. You die in chapter two.' },
	{ id: 'trent-projector', about: 'trent', text: 'The projector. It has been in {trent}\'s bottom drawer the whole time.' },
	{ id: 'trent-target', about: 'trent', text: '{trent}\'s real sales figures, folded very small. There is one sale. It is to {trent:her|his|their} mother.' },
	{ id: 'trent-hair', about: 'trent', text: 'A receipt for a wig, and a second one, for weekends.' },
	{ id: 'dolores-ledger', about: 'dolores', text: 'A second ledger, in green ink. The office lottery syndicate won in 2011. Nobody was told.' },
	{ id: 'dolores-cat', about: 'dolores', text: 'A payslip for a Mr Whiskers, Accounts, eleven years\' service. There is a photo of Mr Whiskers.' },
	{ id: 'dolores-sub', about: 'dolores', text: 'A petty cash slip that says only "submarine (deposit)".' },
	{ id: 'gil-mining', about: 'gil', text: 'A note, in {gil}\'s handwriting: "if anyone asks why the building is warm, DO NOT mention the coins."' },
	{ id: 'gil-passwords', about: 'gil', text: 'Every password in the building on one sticky note. They are all "password", apart from {basil}\'s, which is eleven pages long.' },
	{ id: 'gil-dating', about: 'gil', text: 'A love letter from {gil} to someone called "Rack 4".' },
	{ id: 'imogen-list', about: 'imogen', text: 'A list called PEOPLE WHO WOULD NOT BE MISSED. It is alphabetical, and laminated.' },
	{ id: 'imogen-cake', about: 'imogen', text: 'The birthday cake fund. It is a bank card, and it was last used in Lisbon.' },
	{ id: 'imogen-smile', about: 'imogen', text: 'Index cards. "Smile 1: concern. Smile 2: regret. Smile 3: security has been called."' },
	{ id: 'basil-contract', about: 'basil', text: '{basil}\'s contract, dated 1994, which can\'t be right. Under duties, somebody has typed "see over". There is nothing over.' },
	{ id: 'basil-medal', about: 'basil', text: 'A medal, from a country that no longer exists, for something that has been blacked out.' },
	{ id: 'basil-shares', about: 'basil', text: 'A share certificate. {basil} owns nine per cent of the company. {basil} shares a stapler.' }
];

export function getFind(id: string): Find | null {
	return FINDS.find((f) => f.id === id) ?? null;
}

/** What people say in the break room when there's nothing to learn. */
export const GOSSIP: readonly string[] = [
	'Somebody has been let go. It turns out nobody had met them.',
	'The lift says "going up" in a different voice today. Opinions are divided.',
	'There is a sign-up sheet for the fun run. There is one name on it, and it has been crossed out by its owner.',
	'The coffee machine has a new button with no label. Someone from Legal pressed it and has gone home.',
	'The plant by the window is plastic. The plant by the door is not. People have been watering the wrong one since March.',
	'Accounts and Legal are not speaking. It\'s about a spoon.',
	'The window cleaner knows everyone\'s name. Nobody knows how.',
	'There was a fire drill on the ninth floor and two of them never came back.',
	'Someone upstairs has a slide in their office. An actual slide.',
	'They\'re changing the logo. It will be the same, but it cost four hundred thousand.'
];

// ── The state of a day ──

export type HourTone = 'good' | 'bad' | 'neutral';

/** What the last thing you did came to, for the page. */
export interface OfficeNote {
	title: string;
	text: string;
	tone: HourTone;
	/** "+2 performance", "−16 focus" */
	changes: string[];
}

export interface OfficeDay {
	day: number;
	rank: number;
	/** Minutes since day 1: clocked in, the last thing you did, and the shift's end. */
	startedAt: number;
	lastAt: number;
	endAt: number;
	late: boolean;
	focus: number;
	/** Performance the day has earned or cost so far, on top of the shift's own. */
	standing: number;
	/** Every hour so far, for the timeline. */
	hours: { from: number; to: number; action: string; tone: HourTone }[];
	event: { id: string; who: number | null } | null;
	seen: string[];
	tray: { papers: Paper[]; seconds: number } | null;
	meeting: Meeting | null;
	note: OfficeNote | null;
	lunched: boolean;
	delegated: boolean;
	/** Claims you were paid to pass. */
	bribes: number;
	/** Projects landed today: each counts as an extra shift toward promotion. */
	landed: number;
	/** Skill experience to add at the end. */
	xp: Partial<Record<SkillId, number>>;
	/** Money already in your pocket: bonuses, bribes and the rest, for the summary. */
	extra: number;
}

/** Minutes the next thing you do takes: to the full hour, or the one after when that's too close. */
export function actionMinutes(now: number, endAt: number): number {
	const left = MINUTES_PER_HOUR - (now % MINUTES_PER_HOUR);
	return Math.max(0, Math.min(endAt - now, left < SHORTEST_ACTION ? left + MINUTES_PER_HOUR : left));
}

export type OfficeAction = 'tray' | 'project' | 'delegate' | 'breakroom' | 'slack' | 'snoop' | 'lunch' | 'pitch';
const ACTIONS: readonly OfficeAction[] = ['tray', 'project', 'delegate', 'breakroom', 'slack', 'snoop', 'lunch', 'pitch'];
export function isOfficeAction(v: unknown): v is OfficeAction {
	return ACTIONS.includes(v as OfficeAction);
}

export const ACTION_LABEL: Record<string, string> = {
	tray: 'In-tray', project: 'Project', delegate: 'Delegated', breakroom: 'Break room', slack: 'Slacked off',
	snoop: 'Snooped', lunch: 'Lunch', pitch: 'Pitched', idle: 'Away from your desk'
};

/** The floor's mood about you, in a word. */
export function teamWord(team: number): string {
	if (team >= 80) return 'Adored';
	if (team >= 60) return 'Well liked';
	if (team >= 40) return 'Liked enough';
	if (team >= 20) return 'Tolerated';
	return 'Avoided';
}

export function focusWord(focus: number): string {
	if (focus >= 75) return 'Sharp';
	if (focus >= 50) return 'Awake';
	if (focus >= 25) return 'Drifting';
	return 'Reading the same line again';
}
