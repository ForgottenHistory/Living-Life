/**
 * Mini games: a short round you can play before a work shift, a training
 * session or a class, themed on what you're doing. They're optional (Skip
 * keeps the old behaviour) and only nudge the result: a good shift adds to
 * performance, a good session to the experience gained.
 *
 * Three kinds, each themed per job or training:
 * - `orders`: memorise a short order, then make it in the same order.
 * - `timing`: stop a moving marker inside the zone; the zone shrinks.
 * - `figures`: quick sums or number puzzles against the clock.
 *
 * Scores are 0-1, played and scored in the browser (`MiniGameModal`). The
 * server only clamps them (`parseMiniGameScore`): a single-player game.
 */

export type MiniGameKind = 'orders' | 'timing' | 'figures';

/** What a `figures` round asks. */
export type FiguresTheme = 'sums' | 'multiply' | 'sequence';

export interface MiniGame {
	kind: MiniGameKind;
	title: string;
	/** One line on how to play, shown before it starts. */
	howTo: string;
	/** `orders`: what an order is made of. */
	items?: readonly string[];
	/** `orders`: what one order is called ("order", "drink", "melody"). */
	unit?: string;
	/** `timing`: what a hit is called ("rep", "stride"). */
	hitLabel?: string;
	/** `figures`: which questions. */
	theme?: FiguresTheme;
}

/** How long an `orders` or `figures` round lasts. */
export const MINIGAME_SECONDS = 30;
/** `orders`: orders made for a perfect score. */
export const ORDERS_TARGET = 6;
/** `orders`: items in the first order; one more after every ORDERS_GROW_EVERY made. */
export const ORDERS_START_LENGTH = 3;
export const ORDERS_GROW_EVERY = 2;
export const ORDERS_MAX_LENGTH = 6;
/** `orders`: how long an order shows, per item, before it's hidden. */
export const ORDERS_SHOW_MS_PER_ITEM = 700;
/** `timing`: attempts in a round. */
export const TIMING_ATTEMPTS = 10;
/** `timing`: the zone's width at the start and the end, as a share of the bar. */
export const TIMING_ZONE_START = 0.24;
export const TIMING_ZONE_END = 0.08;
/** `timing`: sweeps across the bar per second at the start and the end. */
export const TIMING_SPEED_START = 0.7;
export const TIMING_SPEED_END = 1.6;
/** `figures`: right answers for a perfect score; a wrong one takes back half a right one. */
export const FIGURES_TARGET = 10;
export const FIGURES_WRONG_COST = 0.5;

/** A perfect shift adds this much performance on top of the shift's own. */
export const MINIGAME_PERFORMANCE_BONUS = 4;
/** A perfect session adds this share of the session's experience. */
export const MINIGAME_XP_BONUS = 0.5;

const INGREDIENTS = ['Noodles', 'Broth', 'Egg', 'Pork', 'Scallion', 'Nori', 'Chili oil', 'Corn'] as const;

/** By career id (`CAREERS` in jobs.ts). */
const CAREER_GAMES: Record<string, MiniGame> = {
	barista: {
		kind: 'orders',
		title: 'Morning rush',
		howTo: 'Memorise each order, then make it in the same order.',
		items: ['Espresso', 'Steamed milk', 'Foam', 'Vanilla', 'Caramel', 'Ice', 'Cocoa', 'Cinnamon'],
		unit: 'order'
	},
	bartender: {
		kind: 'orders',
		title: 'Behind the bar',
		howTo: 'Memorise each drink, then pour it in the same order.',
		items: ['Gin', 'Vodka', 'Rum', 'Tonic', 'Soda', 'Lime', 'Mint', 'Ice', 'Bitters'],
		unit: 'drink'
	},
	chef: {
		kind: 'orders',
		title: 'Dinner service',
		howTo: 'Memorise each bowl, then build it in the same order.',
		items: INGREDIENTS,
		unit: 'bowl'
	},
	promoter: {
		kind: 'orders',
		title: 'The guest list',
		howTo: 'Memorise who is on each list, then wave them in in the same order.',
		items: ['Ava', 'Bastian', 'Chloe', 'Dmitri', 'Esme', 'Felix', 'Gia', 'Hugo'],
		unit: 'list'
	},
	'office-clerk': {
		kind: 'figures',
		title: 'The invoice pile',
		howTo: 'Add up each invoice before the clock runs out.',
		theme: 'sums'
	},
	realtor: {
		kind: 'figures',
		title: 'Crunching numbers',
		howTo: 'Work out each figure before the clock runs out.',
		theme: 'multiply'
	},
	trainer: {
		kind: 'timing',
		title: 'Spotting',
		howTo: 'Press when the marker is in the zone to keep your client on form.',
		hitLabel: 'rep'
	}
};

/** By training id (`TRAININGS` in training.ts). */
const TRAINING_GAMES: Record<string, MiniGame> = {
	gym: {
		kind: 'timing',
		title: 'Reps',
		howTo: 'Press when the marker is in the zone to make each rep count.',
		hitLabel: 'rep'
	},
	'home-gym': {
		kind: 'timing',
		title: 'Reps',
		howTo: 'Press when the marker is in the zone to make each rep count.',
		hitLabel: 'rep'
	},
	weights: {
		kind: 'timing',
		title: 'Heavy set',
		howTo: 'Press when the marker is in the zone to lock out each lift.',
		hitLabel: 'lift'
	},
	'home-weights': {
		kind: 'timing',
		title: 'Heavy set',
		howTo: 'Press when the marker is in the zone to lock out each lift.',
		hitLabel: 'lift'
	},
	bag: {
		kind: 'timing',
		title: 'Work the bag',
		howTo: 'Press when the marker is in the zone to put your weight behind each punch.',
		hitLabel: 'punch'
	},
	spar: {
		kind: 'timing',
		title: 'Combinations',
		howTo: 'Press when the marker is in the zone to land each punch.',
		hitLabel: 'punch'
	},
	run: {
		kind: 'timing',
		title: 'Find your pace',
		howTo: 'Press when the marker is in the zone to keep your stride.',
		hitLabel: 'stride'
	},
	study: {
		kind: 'figures',
		title: 'Problem set',
		howTo: 'Find the next number in each sequence.',
		theme: 'sequence'
	},
	create: {
		kind: 'orders',
		title: 'Play it back',
		howTo: 'Listen to each phrase, then play it back in the same order.',
		items: ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Ti'],
		unit: 'phrase'
	}
};

/** By course id (`COURSES` in courses.ts). */
const COURSE_GAMES: Record<string, MiniGame> = {
	'logic-programming': {
		kind: 'figures',
		title: 'Pop quiz',
		howTo: 'Find the next number in each sequence.',
		theme: 'sequence'
	},
	'creativity-drawing': {
		kind: 'orders',
		title: 'Still life',
		howTo: 'Memorise each sketch, then draw it stroke by stroke in the same order.',
		items: ['Circle', 'Line', 'Curve', 'Shade', 'Square', 'Cross-hatch', 'Highlight'],
		unit: 'sketch'
	},
	'charisma-speaking': {
		kind: 'orders',
		title: 'Rehearse the pitch',
		howTo: 'Memorise each pitch, then deliver it beat by beat in the same order.',
		items: ['Smile', 'Eye contact', 'Their name', 'A question', 'A story', 'A pause', 'A joke', 'The ask'],
		unit: 'pitch'
	},
	'cooking-basics': {
		kind: 'orders',
		title: 'Mise en place',
		howTo: 'Memorise each recipe, then add the ingredients in the same order.',
		items: INGREDIENTS,
		unit: 'recipe'
	}
};

export function miniGameForCareer(careerId: string | null): MiniGame | null {
	return careerId ? (CAREER_GAMES[careerId] ?? null) : null;
}

export function miniGameForTraining(trainingId: string): MiniGame | null {
	return TRAINING_GAMES[trainingId] ?? null;
}

export function miniGameForCourse(courseId: string): MiniGame | null {
	return COURSE_GAMES[courseId] ?? null;
}

/** A score from a request: a number in 0-1, or null for none (skipped, or not sent). */
export function parseMiniGameScore(value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value)) return null;
	return Math.max(0, Math.min(1, value));
}

/** The performance a score adds to a shift. */
export function miniGamePerformance(score: number | null): number {
	return score === null ? 0 : Math.round(MINIGAME_PERFORMANCE_BONUS * score);
}

/** Experience after a score's bonus. */
export function miniGameXp(xp: number, score: number | null): number {
	return score === null ? xp : Math.round(xp * (1 + MINIGAME_XP_BONUS * score));
}

/** `orders`: how many items the next order has, after `made` orders. */
export function orderLength(made: number): number {
	return Math.min(ORDERS_MAX_LENGTH, ORDERS_START_LENGTH + Math.floor(made / ORDERS_GROW_EVERY));
}

export interface FiguresQuestion {
	prompt: string;
	answer: number;
	choices: number[];
	/** Shown before each choice, e.g. "$". */
	prefix: string;
}

const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

function shuffle<T>(list: T[]): T[] {
	for (let i = list.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[list[i], list[j]] = [list[j], list[i]];
	}
	return list;
}

/** Three wrong answers near the right one, all different and above zero. */
function choicesFor(answer: number, spread: number[]): number[] {
	const wrong = new Set<number>();
	for (const d of shuffle([...spread])) {
		for (const sign of shuffle([1, -1])) {
			const v = answer + sign * d;
			if (v > 0 && v !== answer && !wrong.has(v)) {
				wrong.add(v);
				break;
			}
		}
		if (wrong.size === 3) break;
	}
	return shuffle([answer, ...wrong]);
}

/** `figures`: one question of a theme. */
export function figuresQuestion(theme: FiguresTheme): FiguresQuestion {
	if (theme === 'sums') {
		const parts = [randInt(12, 95), randInt(12, 95), randInt(5, 60)];
		const answer = parts.reduce((a, b) => a + b, 0);
		return { prompt: parts.map((p) => `$${p}`).join(' + '), answer, choices: choicesFor(answer, [1, 10, 9, 11, 20]), prefix: '$' };
	}
	if (theme === 'multiply') {
		const a = randInt(3, 12);
		const b = randInt(4, 25) * 10;
		const answer = a * b;
		return { prompt: `${a} weeks at $${b} a week`, answer, choices: choicesFor(answer, [b, 10, 20, a * 10]), prefix: '$' };
	}
	// A sequence: adding a step, doubling, or adding a growing step
	const kind = randInt(0, 2);
	const start = randInt(1, 12);
	let terms: number[];
	if (kind === 0) {
		const step = randInt(3, 13);
		terms = Array.from({ length: 5 }, (_, i) => start + step * i);
	} else if (kind === 1) {
		const factor = randInt(2, 3);
		terms = Array.from({ length: 5 }, (_, i) => start * factor ** i);
	} else {
		const step = randInt(1, 4);
		terms = [start];
		for (let i = 1; i < 5; i++) terms.push(terms[i - 1] + step * i);
	}
	const answer = terms.pop()!;
	const gap = answer - terms[terms.length - 1];
	return { prompt: `${terms.join(', ')}, ?`, answer, choices: choicesFor(answer, [1, 2, gap, Math.max(3, Math.round(gap / 2))]), prefix: '' };
}
