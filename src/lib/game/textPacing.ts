/**
 * How often someone texts you out of the blue: a contact (Cupid-AI's
 * proactive messages, `textService.textFirst`) or a number you don't have
 * (`unknownNumberService`). Paced by the game clock, not by how many things
 * you do: a day of short actions brings no more texts than one long wait.
 * The next one is scheduled on the life (`games.nextTextAt`) and checked
 * after each action (`gameService.maybeTextFirst`).
 */
import { MINUTES_PER_DAY } from './clock';

/** Texts out of the blue per game day, on average (the user's default; General settings → Phone). */
export const DEFAULT_TEXTS_PER_DAY = 1.5;

/** Percent of them from strangers (the user's default). */
export const DEFAULT_STRANGER_TEXT_SHARE = 25;

/**
 * Game minutes until the next text: the average gap for `perDay`, give or
 * take half of it, so they don't land like clockwork but never bunch up
 * the way a chance per action did. Null when `perDay` is 0 (never).
 */
export function nextTextGap(perDay: number, random = Math.random): number | null {
	if (!(perDay > 0)) return null;
	const average = MINUTES_PER_DAY / perDay;
	return Math.max(1, Math.round(average * (0.5 + random())));
}
