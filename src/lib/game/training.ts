/**
 * Training: the clock-moving actions that grant skill experience (skills.ts),
 * besides night classes (courses.ts) and talking to people. Shared by client
 * and server; `trainingService` runs them.
 *
 * Each training has a few durations to pick from, experience per hour, and
 * how much harder than usual it works your needs (exercise tires you and
 * makes you hungry). Where it can be done depends on where you are and, at
 * home, on your home's perks (homes.ts).
 */
import type { SkillId } from './skills';
import { levelFor, parseSkills } from './skills';
import { perksOf } from './homes';
import { FIGHT_CLUB_ID } from './fightclub';

export const GYM_LOCATION_ID = 'gym';
export const PARK_LOCATION_ID = 'park';
export const MARKET_LOCATION_ID = 'market';

/** A single visit to the gym without a membership. */
export const GYM_DAY_FEE = 10;
/** A membership: unlimited visits for GYM_MEMBERSHIP_DAYS. */
export const GYM_MEMBERSHIP_PRICE = 50;
export const GYM_MEMBERSHIP_DAYS = 7;

/** A study at home: logic and creativity practice count this much more. */
export const STUDY_PERK_FACTOR = 1.5;

/** Charisma for each line you say in an encounter, and each text you send. */
export const CHAT_CHARISMA_XP = 2;
export const TEXT_CHARISMA_XP = 1;

export type TrainingId = 'gym' | 'weights' | 'run' | 'home-gym' | 'home-weights' | 'bag' | 'spar' | 'study' | 'create';

export interface Training {
	id: TrainingId;
	label: string;
	/** "Work out" → shown on the button */
	verb: string;
	/** Under the title */
	blurb: string;
	skill: SkillId;
	/** Durations offered, in minutes */
	durations: readonly number[];
	xpPerHour: number;
	/** Extra fatigue and hunger, as a share of their usual waking rise (1 = twice as fast). */
	extraFatigue: number;
	extraHunger: number;
}

export const TRAININGS: readonly Training[] = [
	{
		id: 'gym',
		label: 'Work out',
		verb: 'Train',
		blurb: 'Weights and cardio. Tiring, and it makes you hungry.',
		skill: 'fitness',
		durations: [60, 90, 120],
		xpPerHour: 30,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'weights',
		label: 'Lift weights',
		verb: 'Lift',
		blurb: 'Squats, presses, deadlifts. Heavier than last time.',
		skill: 'strength',
		durations: [60, 90, 120],
		xpPerHour: 30,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'run',
		label: 'Go for a run',
		verb: 'Run',
		blurb: 'Laps of the paths around the pond. Free.',
		skill: 'fitness',
		durations: [30, 60],
		xpPerHour: 20,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'home-gym',
		label: 'Home gym',
		verb: 'Train',
		blurb: 'Your own weights, no queue for the rack.',
		skill: 'fitness',
		durations: [60, 90],
		xpPerHour: 25,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'home-weights',
		label: 'Lift at home',
		verb: 'Lift',
		blurb: 'The rack in your own gym, as heavy as you like.',
		skill: 'strength',
		durations: [60, 90],
		xpPerHour: 25,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'bag',
		label: 'Heavy bag',
		verb: 'Hit',
		blurb: 'A meat hook, a chain and eighty kilos of sand that never hits back.',
		skill: 'strength',
		durations: [30, 60, 90],
		xpPerHour: 25,
		extraFatigue: 1,
		extraHunger: 0.5
	},
	{
		id: 'spar',
		label: 'Spar',
		verb: 'Spar',
		blurb: 'Rounds with whoever is around. You learn to land one, and to see one coming.',
		skill: 'fighting',
		durations: [30, 60, 90],
		xpPerHour: 30,
		extraFatigue: 1.5,
		extraHunger: 0.5
	},
	{
		id: 'study',
		label: 'Study',
		verb: 'Study',
		blurb: 'Books, puzzles, an online course.',
		skill: 'logic',
		durations: [60, 120, 180],
		xpPerHour: 20,
		extraFatigue: 0,
		extraHunger: 0
	},
	{
		id: 'create',
		label: 'Practise creativity',
		verb: 'Practise',
		blurb: 'Paint, write, play.',
		skill: 'creativity',
		durations: [60, 120, 180],
		xpPerHour: 20,
		extraFatigue: 0,
		extraHunger: 0
	}
];

export function getTraining(id: string): Training | null {
	return TRAININGS.find((t) => t.id === id) ?? null;
}

interface Where {
	locationId: string;
	homeId: string | null;
}

/** Whether `training` can be done where you are. */
export function canTrainHere(training: Training, game: Where): boolean {
	const atHome = game.homeId !== null && game.locationId === game.homeId;
	switch (training.id) {
		case 'gym':
		case 'weights':
			return game.locationId === GYM_LOCATION_ID;
		case 'run':
			return game.locationId === PARK_LOCATION_ID;
		case 'home-gym':
		case 'home-weights':
			return atHome && perksOf(game.homeId).gym;
		case 'bag':
		case 'spar':
			return game.locationId === FIGHT_CLUB_ID;
		case 'study':
		case 'create':
			return atHome;
	}
}

export function trainingsHere(game: Where): Training[] {
	return TRAININGS.filter((t) => canTrainHere(t, game));
}

/** Experience for `minutes` of `training` where you are (the study perk counts). */
export function trainingXp(training: Training, minutes: number, homeId: string | null): number {
	const study = (training.id === 'study' || training.id === 'create') && perksOf(homeId).study;
	return Math.round(((training.xpPerHour * minutes) / 60) * (study ? STUDY_PERK_FACTOR : 1));
}

/** Whether `training` is done at City Gym, which wants a day pass or a membership. */
export function needsGymPass(training: Training): boolean {
	return training.id === 'gym' || training.id === 'weights';
}

/** Whether a gym membership covers `day`. */
export function isGymMember(game: { gymMemberUntilDay: number | null }, day: number): boolean {
	return game.gymMemberUntilDay !== null && day < game.gymMemberUntilDay;
}

// ── Creativity: pieces to sell ──

/** Creativity level from which practice finishes pieces worth selling. */
export const SELL_MIN_LEVEL = 3;
/** Minutes of practice (at SELL_MIN_LEVEL or above) that finish one piece. */
export const PIECE_MINUTES = 240;
/** A piece sells for about this much per creativity level, give or take PIECE_PRICE_SPREAD. */
export const PIECE_VALUE_PER_LEVEL = 40;
export const PIECE_PRICE_SPREAD = 0.4;

export function creativityLevel(skills: string): number {
	return levelFor(parseSkills(skills).creativity ?? 0);
}

/** The range a piece sells for at `level`. */
export function pieceRange(level: number): { min: number; max: number } {
	const base = level * PIECE_VALUE_PER_LEVEL;
	return { min: Math.round(base * (1 - PIECE_PRICE_SPREAD)), max: Math.round(base * (1 + PIECE_PRICE_SPREAD)) };
}

// ── Cooking at home ──

/** One meal's worth of groceries at the market. */
export const GROCERY_PRICE = 4;
/** What the market sells at once: a meal, or a week of them. */
export const GROCERY_BUNDLES = [1, 7] as const;
/** Minutes a shop at the market takes. */
export const GROCERY_SHOP_MINUTES = 20;

/** Cooking takes this long as a beginner, COOK_MINUTES_PER_LEVEL less per level, never under COOK_MIN_MINUTES. Then you eat (MEAL_MINUTES). */
export const COOK_BASE_MINUTES = 60;
export const COOK_MINUTES_PER_LEVEL = 5;
export const COOK_MIN_MINUTES = 15;
/** Cooking experience per meal. */
export const COOK_XP = 20;

export function cookingLevel(skills: string): number {
	return levelFor(parseSkills(skills).cooking ?? 0);
}

export function cookMinutes(skills: string): number {
	return Math.max(COOK_MIN_MINUTES, COOK_BASE_MINUTES - cookingLevel(skills) * COOK_MINUTES_PER_LEVEL);
}

/** Whether you can cook where you are: at home, with a kitchen. */
export function canCookHere(game: Where): boolean {
	return game.homeId !== null && game.locationId === game.homeId && perksOf(game.homeId).kitchen;
}
