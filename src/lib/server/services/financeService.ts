import { db } from '../db';
import { businesses, games, lifeEvents, netWorthSnapshots, properties } from '../db/schema';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { memecoinService } from './memecoinService';
import { marketService } from './marketService';
import { reputationService } from './reputationService';
import { formatMoney } from '$lib/game/money';
import { propertiesValue } from '$lib/game/properties';
import { getStock, hourIndex, priceHistory, roundPrice, weeklyDividend } from '$lib/game/stocks';
import {
	COLLECTIONS_AFTER,
	COLLECTIONS_STANDING,
	LATE_FEE,
	MONEY_KINDS,
	creditReport,
	minimumPayment,
	savingsInterest,
	weekOf,
	weekStartDay
} from '$lib/game/finance';

const cents = (n: number) => Math.round(n * 100) / 100;

// Read directly rather than through gameService (catchUps.ts imports this)
async function getGame(gameId: number, userId: number): Promise<Game | null> {
	const [game] = await db
		.select()
		.from(games)
		.where(and(eq(games.id, gameId), eq(games.userId, userId)))
		.limit(1);
	return game ?? null;
}

/** A positive amount of money, to the cent, or a 400. */
function amountOf(value: unknown): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
		throw new GameActionError('Enter an amount above zero', 400);
	}
	return cents(value);
}

async function save(gameId: number, set: Partial<Game>): Promise<Game> {
	const [updated] = await db
		.update(games)
		.set({ ...set, updatedAt: new Date() })
		.where(eq(games.id, gameId))
		.returning();
	return updated;
}

/**
 * The bank: a savings account (interest weekly; rent dips into it when cash
 * runs short; fines and the casino can't touch it) and a credit line to
 * borrow on, priced by your credit score (`$lib/game/finance.ts`). Moving
 * money takes no time and works from anywhere: it's an app.
 */
class FinanceService {
	/** Cash into savings. */
	async deposit(gameId: number, userId: number, value: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const amount = amountOf(value);
		if (amount > game.money) throw new GameActionError(`You only have ${formatMoney(game.money)} in cash`, 409);
		return { game: await save(gameId, { money: cents(game.money - amount), savings: cents(game.savings + amount) }) };
	}

	/** Savings back to cash. */
	async withdraw(gameId: number, userId: number, value: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const amount = amountOf(value);
		if (amount > game.savings) throw new GameActionError(`You only have ${formatMoney(game.savings)} saved`, 409);
		return { game: await save(gameId, { money: cents(game.money + amount), savings: cents(game.savings - amount) }) };
	}

	/** Draw on the credit line, up to what's available. */
	async borrow(gameId: number, userId: number, value: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const amount = amountOf(value);
		const report = creditReport(game);
		if (game.loanMissed > 0) throw new GameActionError('Catch up on your missed payment before borrowing more', 409);
		if (amount > report.available) {
			throw new GameActionError(`You can borrow up to ${formatMoney(report.available)} more`, 409);
		}
		const updated = await save(gameId, { money: cents(game.money + amount), loanBalance: cents(game.loanBalance + amount) });
		await lifeService.log(updated, 'credit', `Borrowed ${formatMoney(amount)} on your credit line. You owe ${formatMoney(updated.loanBalance)}.`, 'neutral');
		return { game: updated };
	}

	/**
	 * Pay down the credit line from cash. Paying at least the minimum while a
	 * payment is overdue brings you back up to date.
	 */
	async repay(gameId: number, userId: number, value: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		if (game.loanBalance <= 0) throw new GameActionError("You don't owe anything", 409);
		const amount = Math.min(amountOf(value), game.loanBalance);
		if (amount > game.money) throw new GameActionError(`You only have ${formatMoney(game.money)} in cash`, 409);
		const balance = cents(game.loanBalance - amount);
		const caughtUp = game.loanMissed > 0 && (balance === 0 || amount >= minimumPayment(game.loanBalance));
		const updated = await save(gameId, {
			money: cents(game.money - amount),
			loanBalance: balance,
			loanMissed: caughtUp ? 0 : game.loanMissed
		});
		if (balance === 0) await lifeService.log(updated, 'credit', 'Paid off your credit line. You owe nothing.', 'good');
		return { game: updated };
	}

	/** What you're worth now: cash, savings, shares, property, less what you owe. */
	async netWorth(game: Game) {
		const portfolio = await marketService.portfolio(game);
		// Meme coin bags count at what selling them now would bring
		const bags = await memecoinService.value(game);
		const owned = await db.select().from(businesses).where(eq(businesses.gameId, game.id));
		// Property counts at what selling it would bring
		const property = propertiesValue(await db.select().from(properties).where(eq(properties.gameId, game.id)));
		const businessDebt = owned.reduce((s, b) => s + b.owed, 0);
		const debt = cents(game.loanBalance + game.rentOwed + businessDebt);
		return {
			cash: game.money,
			savings: game.savings,
			investments: cents(portfolio.value + bags),
			property,
			debt,
			total: cents(game.money + game.savings + portfolio.value + bags + property - debt)
		};
	}

	/** Keep today's net worth for the chart, once a day (property under investments). */
	async snapshot(game: Game): Promise<Partial<Game> | void> {
		if (game.netWorthDay >= game.day) return;
		const worth = await this.netWorth(game);
		await db
			.insert(netWorthSnapshots)
			.values({ gameId: game.id, day: game.day, cash: worth.cash, savings: worth.savings, investments: cents(worth.investments + worth.property), debt: worth.debt })
			.onConflictDoNothing();
		return { netWorthDay: game.day };
	}

	/** Every snapshot, oldest first. */
	async history(gameId: number) {
		return db.select().from(netWorthSnapshots).where(eq(netWorthSnapshots.gameId, gameId)).orderBy(asc(netWorthSnapshots.day));
	}

	/** The money lines of the feed, newest first: the statement. */
	async statement(gameId: number, limit = 40) {
		return db
			.select()
			.from(lifeEvents)
			.where(and(eq(lifeEvents.gameId, gameId), inArray(lifeEvents.kind, [...MONEY_KINDS])))
			.orderBy(desc(lifeEvents.id))
			.limit(limit);
	}

	/**
	 * One Monday: savings interest, dividends on what you hold, then the credit
	 * line's interest and minimum payment (from cash, then savings). Returns
	 * the game as it ends up (not written: the catch-up returns the columns).
	 */
	private async settleWeek(game: Game, week: number): Promise<Game> {
		const day = weekStartDay(week);
		const at = { day, hour: 0, minute: 0 };
		const g = { ...game };

		const interest = savingsInterest(g.savings);
		if (interest > 0) {
			g.savings = cents(g.savings + interest);
			await lifeService.log(g, 'bank', `Savings interest: ${formatMoney(interest)}. You have ${formatMoney(g.savings)} saved.`, 'good', at);
		}

		// Dividends at the price going into Monday
		const now = hourIndex(day, 0);
		let dividends = 0;
		const paid: string[] = [];
		for (const row of await marketService.holdings(g.id)) {
			const stock = getStock(row.ticker);
			if (!stock || stock.dividendYield <= 0) continue;
			const price = roundPrice(priceHistory(g.id, stock, now).prices[now]);
			const amount = cents(row.shares * weeklyDividend(stock, price));
			if (amount > 0) {
				dividends += amount;
				paid.push(`${stock.ticker} ${formatMoney(amount)}`);
			}
		}
		if (dividends > 0) {
			g.money = cents(g.money + dividends);
			await lifeService.log(g, 'market', `Dividends paid: ${formatMoney(cents(dividends))} (${paid.join(', ')}).`, 'good', at);
		}

		if (g.loanBalance > 0) {
			const report = creditReport(g);
			const charge = cents(g.loanBalance * report.weeklyRate);
			g.loanBalance = cents(g.loanBalance + charge);
			const due = minimumPayment(g.loanBalance);
			if (g.money + g.savings >= due) {
				const fromSavings = Math.max(0, cents(due - g.money));
				g.money = cents(g.money - (due - fromSavings));
				g.savings = cents(g.savings - fromSavings);
				g.loanBalance = cents(g.loanBalance - due);
				g.loanMissed = 0;
				g.creditOnTime += 1;
				await lifeService.log(
					g,
					'credit',
					`Credit line payment: ${formatMoney(due)} (interest ${formatMoney(charge)}). ${g.loanBalance > 0 ? `You owe ${formatMoney(g.loanBalance)}.` : 'Paid off.'}`,
					'neutral',
					at
				);
			} else {
				g.loanBalance = cents(g.loanBalance + LATE_FEE);
				g.loanMissed += 1;
				g.creditMissed += 1;
				if (g.loanMissed >= COLLECTIONS_AFTER) {
					// Collections take what they can find, savings first
					const fromSavings = Math.min(g.savings, g.loanBalance);
					g.savings = cents(g.savings - fromSavings);
					g.loanBalance = cents(g.loanBalance - fromSavings);
					const fromCash = Math.min(g.money, g.loanBalance);
					g.money = cents(g.money - fromCash);
					g.loanBalance = cents(g.loanBalance - fromCash);
					g.loanMissed = 0;
					await reputationService.bump(g, 'standing', COLLECTIONS_STANDING, 'debt collectors');
					await lifeService.log(
						g,
						'credit',
						`${COLLECTIONS_AFTER} missed payments: your debt went to collections. They took ${formatMoney(cents(fromSavings + fromCash))}${g.loanBalance > 0 ? ` and you still owe ${formatMoney(g.loanBalance)}` : ''}. Word gets around.`,
						'bad',
						at
					);
				} else {
					await lifeService.log(
						g,
						'credit',
						`Missed your credit line payment of ${formatMoney(due)}: a ${formatMoney(LATE_FEE)} late fee, and your credit score takes a hit. ${COLLECTIONS_AFTER - g.loanMissed} more and it goes to collections.`,
						'bad',
						at
					);
				}
			}
		}
		return g;
	}

	/** Every Monday passed since the last one settled. */
	async catchUpWeeks(game: Game): Promise<Partial<Game> | void> {
		const current = weekOf(game.day);
		// A life from before the bank: start from this week rather than pay out back weeks
		if (game.financeWeek === 0) return { financeWeek: current };
		if (game.financeWeek >= current) return;
		let g = game;
		for (let week = game.financeWeek + 1; week <= current; week++) g = await this.settleWeek(g, week);
		return {
			money: g.money,
			savings: g.savings,
			loanBalance: g.loanBalance,
			loanMissed: g.loanMissed,
			creditOnTime: g.creditOnTime,
			creditMissed: g.creditMissed,
			financeWeek: current
		};
	}
}

export const financeService = new FinanceService();

/** Mondays: interest, dividends and the credit line's payment. */
registerCatchUp('finance', (game) => financeService.catchUpWeeks(game));

/** A net worth snapshot each day, after everything else has settled. */
registerCatchUp('net-worth', (game) => financeService.snapshot(game));
