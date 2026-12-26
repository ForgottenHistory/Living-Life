import { db } from '../db';
import { games, lifeEvents } from '../db/schema';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import type { Game, LifeEvent } from '../db/schema';
import { formatMoney } from '$lib/game/money';
import { EVICTION_AFTER, RENT_PERIOD_DAYS, ROUGH_SLEEP_LOCATION_ID, getHome } from '$lib/game/homes';
import { reputationService } from './reputationService';
import { EVICTION_STANDING } from '$lib/game/underworld';
import { roommateShare } from '$lib/game/homeLife';
import { levelFor, parseSkills, skillLabel, type SkillId } from '$lib/game/skills';

/**
 * Something that runs on the life after the clock has moved, catching up on
 * whatever fell due since it last ran (rent each Monday, a missed shift, …).
 * Must be **idempotent**: it keeps its own "done up to" state on the game and
 * may be called any number of times. Returns the columns to set, or nothing.
 */
export type CatchUpHandler = (game: Game, userId: number) => Promise<Partial<Game> | void> | Partial<Game> | void;

/** Kinds of line the feed doesn't show: they're in the phone's People app instead (peopleService.everyone). */
const QUIET_KINDS = ['rival', 'drama'];

const handlers: { name: string; run: CatchUpHandler }[] = [];

/**
 * Register a catch-up handler, once at module load. Handlers run in the order
 * registered, each seeing the game as the previous one left it.
 */
export function registerCatchUp(name: string, run: CatchUpHandler): void {
	if (handlers.some((h) => h.name === name)) return;
	handlers.push({ name, run });
}

/**
 * The life layer: the feed of things that happened (`life_events`), the
 * catch-up that runs after every clock-moving action, and skill experience.
 */
class LifeService {
	/** Add a line to the life's feed, stamped at the game's time (or `at`). */
	async log(
		game: Pick<Game, 'id' | 'day' | 'hour' | 'minute'>,
		kind: string,
		text: string,
		tone: 'good' | 'bad' | 'neutral' = 'neutral',
		at?: { day: number; hour: number; minute: number }
	): Promise<void> {
		const when = at ?? game;
		await db.insert(lifeEvents).values({
			gameId: game.id,
			day: when.day,
			hour: when.hour,
			minute: when.minute,
			kind,
			text,
			tone,
			createdAt: new Date()
		});
	}

	/** The latest lines of the feed, newest first (without QUIET_KINDS). */
	async recent(gameId: number, limit = 12): Promise<LifeEvent[]> {
		return db
			.select()
			.from(lifeEvents)
			.where(and(eq(lifeEvents.gameId, gameId), notInArray(lifeEvents.kind, QUIET_KINDS)))
			.orderBy(desc(lifeEvents.id))
			.limit(limit);
	}

	/**
	 * Run every catch-up handler (rent, and whatever other systems register)
	 * and return the game as it ends up. Call it after any action that moves
	 * the clock, and on loading the city page (chat moves the clock too).
	 */
	async catchUp(game: Game, userId: number): Promise<Game> {
		let current = game;
		for (const handler of handlers) {
			try {
				const set = await handler.run(current, userId);
				if (set && Object.keys(set).length > 0) {
					const [updated] = await db
						.update(games)
						.set({ ...set, updatedAt: new Date() })
						.where(eq(games.id, current.id))
						.returning();
					current = updated;
				}
			} catch (error) {
				console.error(`Catch-up "${handler.name}" failed:`, error);
			}
		}
		return current;
	}

	/**
	 * Add experience to a skill: the column to set, plus a feed line when it
	 * takes you up a level. Returns `{ skills, levelUp }`.
	 */
	async gainSkill(
		game: Game,
		skill: SkillId,
		xp: number
	): Promise<{ skills: string; levelUp: number | null }> {
		const all = parseSkills(game.skills);
		const before = all[skill] ?? 0;
		const after = before + Math.max(0, xp);
		all[skill] = after;
		const from = levelFor(before);
		const to = levelFor(after);
		if (to > from) {
			await this.log(game, 'skill', `${skillLabel(skill)} went up to level ${to}.`, 'good');
		}
		return { skills: JSON.stringify(all), levelUp: to > from ? to : null };
	}
}

export const lifeService = new LifeService();

/**
 * Rent, every RENT_PERIOD_DAYS from day 1: on each due day passed, the week's
 * rent plus anything owed is taken if you have it. If not, it's owed, and
 * EVICTION_AFTER missed weeks in a row puts you out on the street (you keep
 * the debt, and can't rent again until it's paid). No home, no rent.
 */
registerCatchUp('rent', async (game) => {
	let { money, savings, rentOwed, missedRent, rentDueDay, homeId, locationId, creditOnTime, creditMissed } = game;
	let changed = false;
	while (game.day >= rentDueDay) {
		changed = true;
		const due = { day: rentDueDay, hour: 0, minute: 0 };
		rentDueDay += RENT_PERIOD_DAYS;
		const home = getHome(homeId);
		if (!home) continue;
		// A roommate pays their share (goals: homeLife.ts)
		const share = game.roommateCharacterId ? roommateShare(home.weeklyRent) : 0;
		const rent = Math.round((home.weeklyRent - share) * 100) / 100;
		const total = Math.round((rent + rentOwed) * 100) / 100;
		// Short on cash, the bank covers the rest from savings (finance.ts)
		if (money + savings >= total) {
			const fromSavings = Math.max(0, Math.round((total - money) * 100) / 100);
			money = Math.round((money - (total - fromSavings)) * 100) / 100;
			savings = Math.round((savings - fromSavings) * 100) / 100;
			const covered = fromSavings > 0 ? ` (${formatMoney(fromSavings)} of it from savings)` : '';
			await lifeService.log(
				game,
				'rent',
				rentOwed > 0
					? `Rent taken: ${formatMoney(total)} for ${home.name}, including ${formatMoney(rentOwed)} you owed${covered}.`
					: `Rent taken: ${formatMoney(total)} for ${home.name}${share > 0 ? `; your roommate paid ${formatMoney(share)}` : ''}${covered}.`,
				'neutral',
				due
			);
			// Paying on time builds your credit; settling what you owed doesn't count as on time
			if (rentOwed === 0) creditOnTime += 1;
			rentOwed = 0;
			missedRent = 0;
			continue;
		}
		rentOwed = Math.round((rentOwed + rent) * 100) / 100;
		missedRent += 1;
		creditMissed += 1;
		if (missedRent >= EVICTION_AFTER) {
			await lifeService.log(
				game,
				'home',
				`Evicted from ${home.name} after ${missedRent} weeks of unpaid rent. You owe ${formatMoney(rentOwed)}. Your things are in a bin bag; it's the park bench until you can rent again.`,
				'bad',
				due
			);
			if (locationId === home.id) locationId = ROUGH_SLEEP_LOCATION_ID;
			// Being put out on the street is talked about (underworld: reputation)
			await reputationService.bump(game, 'standing', EVICTION_STANDING, 'evicted');
			homeId = null;
			missedRent = 0;
		} else {
			await lifeService.log(
				game,
				'rent',
				`Couldn't pay rent for ${home.name}. You owe ${formatMoney(rentOwed)}. Miss ${EVICTION_AFTER - missedRent} more and you're out.`,
				'bad',
				due
			);
		}
	}
	if (!changed) return;
	return { money, savings, rentOwed, missedRent, rentDueDay, homeId, locationId, creditOnTime, creditMissed };
});
