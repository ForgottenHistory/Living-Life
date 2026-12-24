/**
 * The fight club: a ladder of bare-knuckle fighters in the basement of an old
 * packing house. You start at the bottom and fight whoever is next up; beat
 * the champion and you hold the title, and defend it. Shared by client and
 * server; pure (chance comes in as `rng`). `fightService` runs it.
 *
 * What you bring is trained elsewhere (training.ts): **strength** is how hard
 * you hit and what you can take, **fighting** is whether you land and whether
 * you read what's coming, **fitness** is your wind. On top of that each
 * exchange is a choice: a jab catches someone slipping, a slip makes a big
 * swing miss and pay for it, a swing beats a jab on damage, a guard gets your
 * breath back.
 */
import { MINUTES_PER_DAY } from './clock';
import { skillLevels } from './skills';

export const FIGHT_CLUB_ID = 'fightclub';

/** Fights are on from this hour… */
export const FIGHTS_FROM_HOUR = 20;
/** …until this one (past midnight). */
export const FIGHTS_UNTIL_HOUR = 3;
export const FIGHTS_LABEL = `${String(FIGHTS_FROM_HOUR).padStart(2, '0')}:00–${String(FIGHTS_UNTIL_HOUR).padStart(2, '0')}:00`;

export function fightsOn(hour: number): boolean {
	return hour >= FIGHTS_FROM_HOUR || hour < FIGHTS_UNTIL_HOUR;
}

/** A fight night: wrapping up, the fight, getting your breath back. */
export const FIGHT_MINUTES = 45;
/** Extra fatigue and hunger, as a share of their usual rise over the fight (training.ts' way). */
export const FIGHT_EXTRA_FATIGUE = 3;
export const FIGHT_EXTRA_HUNGER = 1;

// ── Fighters ──

/** Levels, on the skills' own scale. */
export interface Build {
	strength: number;
	fitness: number;
	fighting: number;
}

export type Move = 'jab' | 'swing' | 'slip' | 'guard';

export const MOVES: readonly { id: Move; label: string; blurb: string }[] = [
	{ id: 'jab', label: 'Jab', blurb: 'Quick and cheap. Catches someone slipping.' },
	{ id: 'swing', label: 'Swing', blurb: 'Hits hard, tires you. Wasted on a slip, blunted by a guard.' },
	{ id: 'slip', label: 'Slip', blurb: 'Makes a swing miss, and you hit back. A jab still finds you.' },
	{ id: 'guard', label: 'Guard', blurb: 'Takes most of the sting out, and you get your breath back.' }
];

export function isMove(value: unknown): value is Move {
	return MOVES.some((m) => m.id === value);
}

export interface Fighter {
	/** Stored on fights and in the ladder's order: don't change. */
	id: string;
	name: string;
	/** What the regulars say about them: how they fight is in here. */
	blurb: string;
	build: Build;
	/** How often they go for each move. */
	style: Record<Move, number>;
	/** What the house pays you for beating them. */
	purse: number;
}

/** The ladder, bottom rung first; the last is the champion. */
export const LADDER: readonly Fighter[] = [
	{
		id: 'paperboy',
		name: 'Danny "Paperboy" Voss',
		blurb: 'Nineteen, all elbows, never stops jabbing. Folds if you catch him clean.',
		build: { strength: 1, fitness: 2, fighting: 1 },
		style: { jab: 5, swing: 2, slip: 1, guard: 2 },
		purse: 80
	},
	{
		id: 'big-lou',
		name: 'Big Lou Tanner',
		blurb: 'A removal man with one idea, and the idea is a right hand from the next postcode.',
		build: { strength: 4, fitness: 1, fighting: 2 },
		style: { jab: 2, swing: 6, slip: 0, guard: 2 },
		purse: 140
	},
	{
		id: 'nurse',
		name: 'Mags "The Nurse" Kilbride',
		blurb: 'Patches people up on weekdays. Sits behind her guard and lets you wear yourself out.',
		build: { strength: 3, fitness: 4, fighting: 3 },
		style: { jab: 4, swing: 1, slip: 1, guard: 5 },
		purse: 220
	},
	{
		id: 'twitch',
		name: 'Twitch',
		blurb: 'Nobody has hit him with a big punch in a year. Everybody has hit him with a small one.',
		build: { strength: 4, fitness: 4, fighting: 4 },
		style: { jab: 2, swing: 2, slip: 5, guard: 1 },
		purse: 340
	},
	{
		id: 'butcher',
		name: 'Rolf "The Butcher" Haske',
		blurb: 'Used to work upstairs, when it was still a packing house. Swings like he still does.',
		build: { strength: 6, fitness: 5, fighting: 5 },
		style: { jab: 2, swing: 5, slip: 1, guard: 2 },
		purse: 500
	},
	{
		id: 'silk',
		name: 'Silk Marlowe',
		blurb: 'Fights in a waistcoat. Jab, slip, jab, slip, and he has never once been out of breath.',
		build: { strength: 5, fitness: 7, fighting: 6 },
		style: { jab: 5, swing: 1, slip: 4, guard: 1 },
		purse: 750
	},
	{
		id: 'iron-vera',
		name: 'Iron Vera Stahl',
		blurb: 'You can hit her all night. People have. She waits behind her guard, then swings once.',
		build: { strength: 8, fitness: 7, fighting: 6 },
		style: { jab: 1, swing: 4, slip: 1, guard: 4 },
		purse: 1100
	},
	{
		id: 'deacon',
		name: 'The Deacon',
		blurb: 'Prays before, apologises after. In between there is no pattern anyone has found.',
		build: { strength: 8, fitness: 8, fighting: 8 },
		style: { jab: 3, swing: 3, slip: 3, guard: 2 },
		purse: 1600
	},
	{
		id: 'marrow',
		name: 'Marrow',
		blurb: 'No first name, no small talk. Slips your best shot and makes you regret having thrown it.',
		build: { strength: 9, fitness: 8, fighting: 9 },
		style: { jab: 2, swing: 3, slip: 4, guard: 2 },
		purse: 2200
	},
	{
		id: 'saint',
		name: 'Josephine "The Saint" Kane',
		blurb: 'Champion for six years. Does everything well and nothing twice.',
		build: { strength: 10, fitness: 10, fighting: 10 },
		style: { jab: 4, swing: 3, slip: 3, guard: 2 },
		purse: 3000
	}
];

export function getFighter(id: string): Fighter | null {
	return LADDER.find((f) => f.id === id) ?? null;
}

/** Whether `rung` (how many of the ladder you've beaten) is the top. */
export function isChampion(rung: number): boolean {
	return rung >= LADDER.length;
}

/** "#10" at the bottom … "#1"; the title for the champion; unranked at rung 0. */
export function rankLabel(rung: number): string {
	if (isChampion(rung)) return 'Champion';
	return rung <= 0 ? 'Unranked' : `#${LADDER.length + 1 - rung}`;
}

/** The top fighters who take turns coming for your title. */
export const CHALLENGERS = 3;
/** Each defence in a row, the next challenger comes back this many levels better. */
export const CHALLENGER_LEVELS_PER_DEFENCE = 0.4;

/**
 * Who you fight next, and where they stand on the ladder: the next rung up,
 * or with the title a challenger from the top (the old champion first), better
 * with each defence.
 */
export function nextOpponent(rung: number, defences: number): { fighter: Fighter; index: number } {
	if (!isChampion(rung)) return { fighter: LADDER[Math.max(0, rung)], index: Math.max(0, rung) };
	const index = LADDER.length - 1 - (defences % CHALLENGERS);
	const base = LADDER[index];
	const more = defences * CHALLENGER_LEVELS_PER_DEFENCE;
	const { strength, fitness, fighting } = base.build;
	return { fighter: { ...base, build: { strength: strength + more, fitness: fitness + more, fighting: fighting + more } }, index };
}

export function buildOf(skills: string): Build {
	const { strength, fitness, fighting } = skillLevels(skills);
	return { strength, fitness, fighting };
}

// ── Bruises ──

export const BRUISES_MAX = 100;
/** Bruises heal by this much a day. */
export const BRUISES_HEAL_PER_DAY = 30;
/** More bruised than this and the doorman won't let you fight. */
export const BRUISES_CLEARED = 50;
/** A fight that takes all you have leaves this much; less, in proportion. */
export const BRUISES_PER_FIGHT = 70;
/** On top, if you were knocked out. */
export const BRUISES_KNOCKOUT = 20;

/** Bruises now, from what they were at `at` (absMinutes): they heal as time passes. */
export function bruisesNow(fighter: { bruises: number; bruisesAt: number } | null, now: number): number {
	if (!fighter) return 0;
	return Math.max(0, fighter.bruises - ((now - fighter.bruisesAt) / MINUTES_PER_DAY) * BRUISES_HEAL_PER_DAY);
}

/** Minutes until bruises are down to where you're let fight again (0 = now). */
export function minutesToCleared(bruises: number): number {
	return Math.max(0, Math.ceil(((bruises - BRUISES_CLEARED) / BRUISES_HEAL_PER_DAY) * MINUTES_PER_DAY));
}

export function bruisesLevel(bruises: number): { label: string; tone: 'fine' | 'mild' | 'moderate' | 'pressing' | 'critical' } {
	if (bruises > 75) return { label: 'Wrecked', tone: 'critical' };
	if (bruises > BRUISES_CLEARED) return { label: 'Badly hurt', tone: 'pressing' };
	if (bruises >= 25) return { label: 'Battered', tone: 'moderate' };
	if (bruises >= 1) return { label: 'Bruised', tone: 'mild' };
	return { label: 'Fresh', tone: 'fine' };
}

// ── The fight ──

export const ROUNDS = 3;
export const EXCHANGES_PER_ROUND = 5;
const EXCHANGES = ROUNDS * EXCHANGES_PER_ROUND;

export const HEALTH_BASE = 80;
export const HEALTH_PER_STRENGTH = 4;
export const HEALTH_PER_FITNESS = 2;
export const WIND_BASE = 50;
export const WIND_PER_FITNESS = 5;

export function maxHealth(b: Build): number {
	return Math.round(HEALTH_BASE + b.strength * HEALTH_PER_STRENGTH + b.fitness * HEALTH_PER_FITNESS);
}

export function maxWind(b: Build): number {
	return Math.round(WIND_BASE + b.fitness * WIND_PER_FITNESS);
}

/** Damage before strength, and the wind each move takes (a guard gives some back). */
export const JAB_DAMAGE = 8;
export const SWING_DAMAGE = 17;
export const COUNTER_DAMAGE = 17;
export const WIND_COST: Record<Move, number> = { jab: 5, swing: 14, slip: 5, guard: -12 };
/** Wind back between rounds. */
export const CORNER_WIND = 20;
export const DAMAGE_PER_STRENGTH = 0.07;
/** A hit is this much more or less than usual. */
export const DAMAGE_SPREAD = 0.2;
/** What gets through a guard. */
export const GUARD_JAB = 0.25;
export const GUARD_SWING = 0.4;
/** Out of wind (less than the move takes), a hit lands with this much of its weight. */
export const WINDED_FACTOR = 0.5;
export const HIT_BASE = 0.82;
export const HIT_PER_LEVEL = 0.035;
export const HIT_MIN = 0.45;
export const HIT_MAX = 0.97;
/** How often you read their next move right, and how much each level of fighting over theirs helps. */
export const READ_BASE = 0.42;
export const READ_PER_LEVEL = 0.05;
export const READ_MIN = 0.25;
export const READ_MAX = 0.92;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function hitChance(attacker: Build, defender: Build): number {
	return clamp(HIT_BASE + (attacker.fighting - defender.fighting) * HIT_PER_LEVEL, HIT_MIN, HIT_MAX);
}

export function readChance(you: Build, them: Build): number {
	return clamp(READ_BASE + (you.fighting - them.fighting) * READ_PER_LEVEL, READ_MIN, READ_MAX);
}

/** What you see before each move: a tell, and the move it usually means. */
export const TELLS: Record<Move, readonly string[]> = {
	jab: ['Their lead hand twitches.', 'They edge in behind their front shoulder.', 'They are measuring the distance.'],
	swing: ['They plant their back foot.', 'Their right shoulder drops.', 'They wind up and hope you missed it.'],
	slip: ['Their weight goes to their toes.', 'Their hands are low and their head is moving.', 'They are waiting for you to throw.'],
	guard: ['Their elbows come in.', 'They cover up and breathe.', 'They step back behind their gloves.']
};

/** One side in the ring. */
export interface Corner {
	build: Build;
	health: number;
	maxHealth: number;
	wind: number;
	maxWind: number;
}

export interface Exchange {
	round: number;
	you: Move;
	them: Move;
	/** Damage each did to the other. */
	dealt: number;
	taken: number;
	text: string;
}

export type FightEnd = 'knockout' | 'decision' | 'towel' | 'left';

export interface FightState {
	you: Corner;
	them: Corner;
	/** Exchanges so far, oldest first. */
	log: Exchange[];
	/** What they'll do next, and what it looks like to you (never `next` to the client). */
	next: Move;
	tell: { move: Move; text: string };
	result: { won: boolean; by: FightEnd } | null;
}

type Rng = () => number;

function pick<T>(list: readonly T[], rng: Rng): T {
	return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

function corner(build: Build, condition = 1): Corner {
	const health = maxHealth(build);
	const wind = maxWind(build);
	return { build, health: Math.max(1, Math.round(health * condition)), maxHealth: health, wind, maxWind: wind };
}

/** Their next move: their style, but blown they cover up, and they can't swing on empty. */
function chooseMove(style: Record<Move, number>, them: Corner, rng: Rng): Move {
	const tired = them.wind < WIND_COST.swing;
	const weights = MOVES.map((m) => ({
		id: m.id,
		weight: tired ? (m.id === 'swing' ? 0 : m.id === 'guard' ? style.guard + 4 : style[m.id]) : style[m.id]
	}));
	let roll = rng() * weights.reduce((sum, w) => sum + w.weight, 0);
	for (const w of weights) {
		roll -= w.weight;
		if (roll < 0) return w.id;
	}
	return 'jab';
}

/** The tell for `next`: the right one as often as you read them, otherwise another's. */
function tellFor(next: Move, chance: number, rng: Rng): FightState['tell'] {
	const move = rng() < chance ? next : pick(MOVES.filter((m) => m.id !== next), rng).id;
	return { move, text: pick(TELLS[move], rng) };
}

/**
 * A fight about to start. `condition` (0-1) is how much of your health you
 * walk in with: bruises you haven't slept off count against you. `rested`
 * (0-1) is the same for your wind.
 */
export function startFight(you: Build, fighter: Fighter, condition: number, rested: number, rng: Rng): FightState {
	const mine = corner(you, condition);
	mine.wind = Math.round(mine.maxWind * rested);
	const them = corner(fighter.build);
	const next = chooseMove(fighter.style, them, rng);
	return { you: mine, them, log: [], next, tell: tellFor(next, readChance(you, fighter.build), rng), result: null };
}

/** What `attacker`'s `move` does to `defender`, who does `answer`. */
function damage(attacker: Corner, move: Move, defender: Corner, answer: Move, rng: Rng): number {
	let base: number;
	let sure = false;
	if (move === 'jab') base = answer === 'guard' ? JAB_DAMAGE * GUARD_JAB : JAB_DAMAGE;
	else if (move === 'swing') base = answer === 'slip' ? 0 : answer === 'guard' ? SWING_DAMAGE * GUARD_SWING : SWING_DAMAGE;
	else if (move === 'slip' && answer === 'swing') {
		// They've missed and they're wide open
		base = COUNTER_DAMAGE;
		sure = true;
	} else base = 0;
	if (base === 0) return 0;
	if (!sure && rng() >= hitChance(attacker.build, defender.build)) return 0;
	const winded = attacker.wind < Math.max(0, WIND_COST[move]) ? WINDED_FACTOR : 1;
	const spread = 1 - DAMAGE_SPREAD + rng() * DAMAGE_SPREAD * 2;
	return Math.max(1, Math.round(base * (1 + attacker.build.strength * DAMAGE_PER_STRENGTH) * winded * spread));
}

/** How an exchange went, told to you. */
function describe(you: Move, them: Move, dealt: number, taken: number): string {
	if (you === 'slip' && them === 'swing') return 'You slip the big one and hit them on the way past.';
	if (you === 'swing' && them === 'slip') return 'You swing at where they were. They hit you from where they are.';
	const mine =
		you === 'jab'
			? dealt > 0
				? them === 'guard'
					? 'Your jab thuds into their guard'
					: them === 'slip'
						? 'Your jab catches them mid-slip'
						: 'Your jab lands'
				: 'Your jab falls short'
			: you === 'swing'
				? dealt > 0
					? them === 'guard'
						? 'Your swing shakes them through their guard'
						: 'Your swing lands flush'
					: 'Your swing hits nothing'
				: you === 'slip'
					? 'You slip'
					: 'You cover up';
	const theirs =
		them === 'jab'
			? taken > 0
				? you === 'guard'
					? 'their jab hits your arms'
					: you === 'slip'
						? 'their jab follows you and lands'
						: 'their jab lands'
				: 'their jab misses'
			: them === 'swing'
				? taken > 0
					? you === 'guard'
						? 'their swing still rattles you'
						: 'their swing lands hard'
					: 'their swing goes wide'
				: them === 'slip'
					? you === 'slip' || you === 'guard'
						? 'they dance around nothing'
						: null
					: you === 'guard' || you === 'slip'
						? 'they keep their hands up'
						: null;
	return theirs ? `${mine}; ${theirs}.` : `${mine}.`;
}

const share = (c: Corner) => c.health / c.maxHealth;

/** The round (1-ROUNDS) the next exchange belongs to. */
export function roundOf(exchanges: number): number {
	return Math.min(ROUNDS, Math.floor(exchanges / EXCHANGES_PER_ROUND) + 1);
}

/** One exchange: both moves at once. Returns the new state; `state` is left alone. */
export function exchange(state: FightState, move: Move, fighter: Fighter, rng: Rng): FightState {
	if (state.result) return state;
	const them = state.next;
	const dealt = damage(state.you, move, state.them, them, rng);
	const taken = damage(state.them, them, state.you, move, rng);
	const after = (c: Corner, hurt: number, m: Move): Corner => ({
		...c,
		health: Math.max(0, c.health - hurt),
		wind: clamp(c.wind - WIND_COST[m], 0, c.maxWind)
	});
	const you = after(state.you, taken, move);
	const foe = after(state.them, dealt, them);
	const log = [...state.log, { round: roundOf(state.log.length), you: move, them, dealt, taken, text: describe(move, them, dealt, taken) }];

	let result: FightState['result'] = null;
	if (foe.health === 0 || you.health === 0) {
		// Both down at once: whoever hit harder is the one who gets up
		result = { won: foe.health === 0 && (you.health > 0 || dealt > taken), by: 'knockout' };
	} else if (log.length >= EXCHANGES) {
		// The room decides, and it takes more than a draw to move up
		result = { won: share(you) > share(foe), by: 'decision' };
	} else if (log.length % EXCHANGES_PER_ROUND === 0) {
		you.wind = Math.min(you.maxWind, you.wind + CORNER_WIND);
		foe.wind = Math.min(foe.maxWind, foe.wind + CORNER_WIND);
	}
	const next = chooseMove(fighter.style, foe, rng);
	return { you, them: foe, log, next, tell: tellFor(next, readChance(you.build, foe.build), rng), result };
}

/** Bruises from a fight, on top of what you walked in with. */
export function bruisesFrom(startHealth: number, state: FightState): number {
	const lost = (startHealth - state.you.health) / state.you.maxHealth;
	const out = state.result?.by === 'knockout' && !state.result.won;
	return Math.round(lost * BRUISES_PER_FIGHT + (out ? BRUISES_KNOCKOUT : 0));
}

// ── The book ──

/** What you can put on yourself, as shares of the purse: the house only takes so much on one fight. */
export const BET_SHARES: readonly number[] = [0.25, 0.5, 1];
/** The house keeps this much of fair odds. */
export const BOOK_MARGIN = 0.12;
/** Odds never pay less than this on top of your stake, or more. */
export const ODDS_MIN = 1.1;
export const ODDS_MAX = 8;
/** How much a level of difference (all three, on average) moves the book. */
export const BOOK_PER_LEVEL = 0.8;

export function betOptions(purse: number): number[] {
	return BET_SHARES.map((s) => Math.round(purse * s));
}

/** The book's idea of your chances: levels and the state you turn up in. */
export function bookChance(you: Build, them: Build, condition: number): number {
	const gap = (you.strength - them.strength + (you.fitness - them.fitness) * 0.5 + (you.fighting - them.fighting) * 1.5) / 3;
	return 1 / (1 + Math.exp(-(gap * BOOK_PER_LEVEL + 0.5 - (1 - condition) * 5)));
}

/** What a winning bet pays back per dollar, stake included. */
export function bookOdds(chance: number): number {
	return Math.round(clamp((1 - BOOK_MARGIN) / chance, ODDS_MIN, ODDS_MAX) * 100) / 100;
}

// ── What it gets you ──

/** Fighting experience for turning up, and more for winning. */
export const FIGHT_XP = 25;
export const FIGHT_WIN_XP = 25;
/** Word gets round the wrong circles (underworld.ts' notoriety). */
export const RUNG_NOTORIETY = 1.5;
export const TITLE_NOTORIETY = 10;
/** A fight you've had shows in your scenarios for this many days. */
export const FIGHT_TALK_DAYS = 5;
