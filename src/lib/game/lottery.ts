/**
 * The city lottery: a ticket from the till at FreshWay Supermarket, a weekly
 * draw. Shared by client and server; pure.
 *
 * Tickets are quick picks, drawn on the server. The winning numbers of each
 * draw are seeded from the life and the draw day (`seeded` in stocks.ts), so
 * a draw has one result however often it's looked at.
 */
import { DAYS_PER_WEEK, weekday } from './clock';
import { seeded } from './stocks';

/** Where tickets are sold (a location id): only there, while it's open. */
export const LOTTERY_LOCATION_ID = 'market';
export const LOTTERY_TICKET_PRICE = 2;
/** Each ticket is LOTTERY_PICKS different numbers from 1 to LOTTERY_POOL. */
export const LOTTERY_PICKS = 6;
export const LOTTERY_POOL = 40;
/** Draws are on this weekday at this hour. */
export const LOTTERY_DRAW_WEEKDAY = 'sunday';
export const LOTTERY_DRAW_HOUR = 20;

/** What matching N numbers pays. Six is the jackpot: a penthouse for years. */
export const LOTTERY_PRIZES: Record<number, number> = {
	3: 5,
	4: 100,
	5: 5000,
	6: 1000000
};

/** The day of the next draw a ticket bought at (day, hour) goes into. */
export function nextDrawDay(day: number, hour: number): number {
	for (let d = day; d < day + DAYS_PER_WEEK + 1; d++) {
		if (weekday(d).id === LOTTERY_DRAW_WEEKDAY && (d > day || hour < LOTTERY_DRAW_HOUR)) return d;
	}
	return day + DAYS_PER_WEEK;
}

/** Whether the draw on `drawDay` has happened by (day, hour). */
export function isDrawn(drawDay: number, day: number, hour: number): boolean {
	return day > drawDay || (day === drawDay && hour >= LOTTERY_DRAW_HOUR);
}

/** `count` different numbers from 1..LOTTERY_POOL, sorted, from a uniform source. */
export function pickNumbers(random: () => number, count = LOTTERY_PICKS): number[] {
	const pool = Array.from({ length: LOTTERY_POOL }, (_, i) => i + 1);
	for (let i = pool.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[pool[i], pool[j]] = [pool[j], pool[i]];
	}
	return pool.slice(0, count).sort((a, b) => a - b);
}

/** This life's winning numbers for the draw on `drawDay`. */
export function winningNumbers(gameId: number, drawDay: number): number[] {
	let n = 0;
	return pickNumbers(() => seeded(gameId, 'lottery', drawDay, n++));
}

export function prizeFor(matches: number): number {
	return LOTTERY_PRIZES[matches] ?? 0;
}

export function countMatches(ticket: number[], winning: number[]): number {
	const set = new Set(winning);
	return ticket.filter((n) => set.has(n)).length;
}
