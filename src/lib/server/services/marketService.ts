import { randomInt } from 'node:crypto';
import { db } from '../db';
import { games, stockHoldings, lotteryTickets, marketOrders } from '../db/schema';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type { Game, MarketOrder, StockHolding } from '../db/schema';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import { weekdayLabel, hourLabel } from '$lib/game/clock';
import {
	TRADE_FEED_THRESHOLD,
	fromHourIndex,
	getStock,
	hourIndex,
	marketOpen,
	nextOpen,
	percentLabel,
	priceHistory,
	priceLabel,
	quotes,
	roundPrice,
	tradeFee,
	type Quote,
	type Stock
} from '$lib/game/stocks';
import {
	LOTTERY_DRAW_HOUR,
	LOTTERY_LOCATION_ID,
	LOTTERY_TICKET_PRICE,
	countMatches,
	isDrawn,
	nextDrawDay,
	pickNumbers,
	prizeFor,
	winningNumbers
} from '$lib/game/lottery';

const cents = (n: number) => Math.round(n * 100) / 100;

/** How many closed orders the app lists. */
const CLOSED_ORDERS_SHOWN = 10;

// Read directly rather than through gameService: this module registers
// catch-ups, and gameService imports catchUps.ts, which imports this.
async function getGame(gameId: number, userId: number): Promise<Game | null> {
	const [game] = await db
		.select()
		.from(games)
		.where(and(eq(games.id, gameId), eq(games.userId, userId)))
		.limit(1);
	return game ?? null;
}

export interface HoldingView {
	ticker: string;
	shares: number;
	avgCost: number;
	value: number;
	/** Unrealised profit or loss against what you paid. */
	gain: number;
}

export interface Portfolio {
	holdings: HoldingView[];
	value: number;
	cost: number;
	gain: number;
}

/** A lottery ticket as the page shows it. */
export interface TicketView {
	id: number;
	drawDay: number;
	numbers: number[];
	matches: number | null;
	prize: number | null;
}

/**
 * The stock market and the lottery: trading from anywhere (no time, while the
 * market's open, a fee per trade), and tickets from any public place. Prices
 * are computed from the life (`$lib/game/stocks.ts`), never stored.
 */
class MarketService {
	async holdings(gameId: number): Promise<StockHolding[]> {
		return db.select().from(stockHoldings).where(eq(stockHoldings.gameId, gameId));
	}

	/** Every ticker's quote at the game's time. */
	quotes(game: Game): Quote[] {
		return quotes(game.id, game.day, game.hour);
	}

	/** What you own, priced now. */
	async portfolio(game: Game, current: Quote[] = this.quotes(game)): Promise<Portfolio> {
		const rows = await this.holdings(game.id);
		const holdings = rows
			.map((row) => {
				const price = current.find((q) => q.ticker === row.ticker)?.price ?? 0;
				const value = cents(row.shares * price);
				return { ticker: row.ticker, shares: row.shares, avgCost: row.avgCost, value, gain: cents(value - row.shares * row.avgCost) };
			})
			.sort((a, b) => b.value - a.value);
		const value = cents(holdings.reduce((s, h) => s + h.value, 0));
		const cost = cents(rows.reduce((s, r) => s + r.shares * r.avgCost, 0));
		return { holdings, value, cost, gain: cents(value - cost) };
	}

	/** The stock to trade at its price now, or a 4xx why not. */
	private tradable(game: Game, ticker: unknown, shares: unknown) {
		const stock = typeof ticker === 'string' ? getStock(ticker) : null;
		if (!stock) throw new GameActionError('No such stock', 400);
		if (typeof shares !== 'number' || !Number.isInteger(shares) || shares <= 0) {
			throw new GameActionError('Shares are bought and sold in whole numbers', 400);
		}
		if (!marketOpen(stock, game.day, game.hour)) {
			const opens = nextOpen(stock, game.day, game.hour);
			throw new GameActionError(
				`The market is closed. It opens ${opens.day === game.day ? 'today' : weekdayLabel(opens.day)} at ${hourLabel(opens.hour)}`,
				409
			);
		}
		const now = hourIndex(game.day, game.hour);
		const price = roundPrice(priceHistory(game.id, stock, now).prices[now]);
		return { stock, price, now };
	}

	/**
	 * Add `count` shares bought at `price` to your holdings: what it costs with
	 * the fee, or a 409 if `money` doesn't cover it. Writes only the holding;
	 * the caller sets the money (an action, or a catch-up returning columns).
	 */
	private async addShares(gameId: number, money: number, stock: Stock, count: number, price: number, now: number) {
		const value = cents(count * price);
		const total = cents(value + tradeFee(value));
		if (total > money) {
			throw new GameActionError(`That costs ${formatMoney(total)} with the fee; you have ${formatMoney(money)}`, 409);
		}
		const [held] = await db
			.select()
			.from(stockHoldings)
			.where(and(eq(stockHoldings.gameId, gameId), eq(stockHoldings.ticker, stock.ticker)));
		if (held) {
			const after = held.shares + count;
			await db
				.update(stockHoldings)
				.set({ shares: after, avgCost: (held.shares * held.avgCost + total) / after })
				.where(eq(stockHoldings.id, held.id));
		} else {
			await db.insert(stockHoldings).values({ gameId, ticker: stock.ticker, shares: count, avgCost: total / count, newsUpTo: now });
		}
		return total;
	}

	/**
	 * Take `count` shares sold at `price` out of your holdings: what you get
	 * after the fee and the profit or loss on them, or a 409 if you don't have
	 * them. Writes only the holding, like addShares.
	 */
	private async removeShares(gameId: number, stock: Stock, count: number, price: number) {
		const [held] = await db
			.select()
			.from(stockHoldings)
			.where(and(eq(stockHoldings.gameId, gameId), eq(stockHoldings.ticker, stock.ticker)));
		if (!held || held.shares < count) {
			throw new GameActionError(`You only have ${held?.shares ?? 0} ${stock.ticker}`, 409);
		}
		const value = cents(count * price);
		const proceeds = cents(Math.max(0, value - tradeFee(value)));
		const gain = cents(proceeds - count * held.avgCost);
		if (held.shares === count) {
			await db.delete(stockHoldings).where(eq(stockHoldings.id, held.id));
		} else {
			await db.update(stockHoldings).set({ shares: held.shares - count }).where(eq(stockHoldings.id, held.id));
		}
		return { proceeds, gain };
	}

	/** A sale worth telling: into the feed. */
	private async logSale(game: Game, stock: Stock, count: number, proceeds: number, gain: number, at?: { day: number; hour: number; minute: number }) {
		if (Math.abs(gain) < TRADE_FEED_THRESHOLD) return;
		await lifeService.log(
			game,
			'market',
			gain > 0
				? `Sold ${count} ${stock.ticker} for ${formatMoney(proceeds)}: ${formatMoney(gain)} profit.`
				: `Sold ${count} ${stock.ticker} for ${formatMoney(proceeds)}: a ${formatMoney(-gain)} loss.`,
			gain > 0 ? 'good' : 'bad',
			at
		);
	}

	/** Buy `shares` of `ticker` at the price now, plus the fee. Takes no time. */
	async buy(gameId: number, userId: number, ticker: unknown, shares: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const { stock, price, now } = this.tradable(game, ticker, shares);
		const total = await this.addShares(gameId, game.money, stock, shares as number, price, now);
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money - total), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated, price, total };
	}

	/** Sell `shares` of `ticker` at the price now, less the fee. Takes no time. */
	async sell(gameId: number, userId: number, ticker: unknown, shares: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const { stock, price } = this.tradable(game, ticker, shares);
		const count = shares as number;
		const { proceeds, gain } = await this.removeShares(gameId, stock, count, price);
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money + proceeds), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await this.logSale(updated, stock, count, proceeds, gain);
		return { game: updated, price, proceeds, gain };
	}

	/**
	 * Place an order that waits on a price: a limit (buy at or under, sell at
	 * or over) or a stop (sell at or under: a stop-loss; buy at or over).
	 * From anywhere, any time, even with the market shut; nothing is reserved,
	 * so it's cancelled if you can't cover it when it fills. Takes no time.
	 */
	async placeOrder(gameId: number, userId: number, body: Record<string, unknown>) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		const stock = typeof body.ticker === 'string' ? getStock(body.ticker) : null;
		if (!stock) throw new GameActionError('No such stock', 400);
		const side = body.side;
		const kind = body.kind;
		if (side !== 'buy' && side !== 'sell') throw new GameActionError('Buy or sell?', 400);
		if (kind !== 'limit' && kind !== 'stop') throw new GameActionError('A limit or a stop?', 400);
		const shares = body.shares;
		if (typeof shares !== 'number' || !Number.isInteger(shares) || shares <= 0) {
			throw new GameActionError('Shares are bought and sold in whole numbers', 400);
		}
		const price = typeof body.price === 'number' && Number.isFinite(body.price) ? roundPrice(body.price) : 0;
		if (price <= 0) throw new GameActionError('Name a price above zero', 400);
		if (side === 'sell') {
			const [held] = await db
				.select()
				.from(stockHoldings)
				.where(and(eq(stockHoldings.gameId, gameId), eq(stockHoldings.ticker, stock.ticker)));
			if (!held || held.shares < shares) throw new GameActionError(`You only have ${held?.shares ?? 0} ${stock.ticker}`, 409);
		}
		const now = hourIndex(game.day, game.hour);
		const [order] = await db
			.insert(marketOrders)
			.values({ gameId, ticker: stock.ticker, side, kind, shares, price, placedAt: now, checkedTo: now })
			.returning();
		return { order };
	}

	/** Call off an open order. Takes no time. */
	async cancelOrder(gameId: number, userId: number, orderId: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		if (typeof orderId !== 'number') throw new GameActionError('Which order?', 400);
		const [order] = await db
			.update(marketOrders)
			.set({ status: 'cancelled', closedAt: hourIndex(game.day, game.hour), note: 'You cancelled it' })
			.where(and(eq(marketOrders.id, orderId), eq(marketOrders.gameId, gameId), eq(marketOrders.status, 'open')))
			.returning();
		if (!order) throw new GameActionError('That order is no longer open', 409);
		return { order };
	}

	/** Open orders, and the latest closed ones (newest first). */
	async orders(gameId: number): Promise<{ open: MarketOrder[]; closed: MarketOrder[] }> {
		const rows = await db.select().from(marketOrders).where(eq(marketOrders.gameId, gameId)).orderBy(desc(marketOrders.id));
		return {
			open: rows.filter((o) => o.status === 'open'),
			closed: rows.filter((o) => o.status !== 'open').sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0)).slice(0, CLOSED_ORDERS_SHOWN)
		};
	}

	/**
	 * The `market-orders` catch-up: every open order is walked hour by hour
	 * from where it was last checked to now, and fills at the first trading
	 * hour its price is reached, at that hour's price. Returns your money
	 * after the fills (catch-ups set columns rather than write the game).
	 */
	async fillOrders(game: Game): Promise<number | null> {
		const open = await db
			.select()
			.from(marketOrders)
			.where(and(eq(marketOrders.gameId, game.id), eq(marketOrders.status, 'open')))
			.orderBy(asc(marketOrders.id));
		const now = hourIndex(game.day, game.hour);
		let money = game.money;
		let changed = false;
		for (const order of open) {
			if (order.checkedTo >= now) continue;
			const stock = getStock(order.ticker);
			if (!stock) continue;
			const { prices } = priceHistory(game.id, stock, now);
			let hit: number | null = null;
			for (let i = order.checkedTo + 1; i <= now; i++) {
				const t = fromHourIndex(i);
				if (!marketOpen(stock, t.day, t.hour)) continue;
				const p = roundPrice(prices[i]);
				const reached =
					order.kind === 'limit' ? (order.side === 'buy' ? p <= order.price : p >= order.price) : order.side === 'sell' ? p <= order.price : p >= order.price;
				if (reached) {
					hit = i;
					break;
				}
			}
			if (hit === null) {
				await db.update(marketOrders).set({ checkedTo: now }).where(eq(marketOrders.id, order.id));
				continue;
			}
			const price = roundPrice(prices[hit]);
			const at = { ...fromHourIndex(hit), minute: 0 };
			const what = `${order.kind === 'stop' ? (order.side === 'sell' ? 'Stop-loss' : 'Stop buy') : 'Limit order'}`;
			try {
				if (order.side === 'buy') {
					const total = await this.addShares(game.id, money, stock, order.shares, price, hit);
					money = cents(money - total);
					await lifeService.log(game, 'market', `${what} filled: bought ${order.shares} ${stock.ticker} at ${priceLabel(price)} (${formatMoney(total)} with the fee).`, 'neutral', at);
				} else {
					const { proceeds, gain } = await this.removeShares(game.id, stock, order.shares, price);
					money = cents(money + proceeds);
					await lifeService.log(
						game,
						'market',
						`${what} filled: sold ${order.shares} ${stock.ticker} at ${priceLabel(price)} for ${formatMoney(proceeds)} (${gain >= 0 ? '+' : '−'}${formatMoney(Math.abs(gain))}).`,
						gain >= 0 ? 'good' : 'bad',
						at
					);
				}
				changed = true;
				await db.update(marketOrders).set({ status: 'filled', closedAt: hit, checkedTo: hit, fillPrice: price }).where(eq(marketOrders.id, order.id));
			} catch (error) {
				if (!(error instanceof GameActionError)) throw error;
				// Couldn't cover it, or the shares are gone: called off, and said
				await db.update(marketOrders).set({ status: 'cancelled', closedAt: hit, checkedTo: hit, note: error.message }).where(eq(marketOrders.id, order.id));
				await lifeService.log(game, 'market', `${what} for ${order.shares} ${stock.ticker} at ${priceLabel(order.price)} was cancelled: ${error.message}.`, 'bad', at);
			}
		}
		return changed ? money : null;
	}

	/**
	 * Buy `count` quick-pick tickets for the next draw, at the supermarket's
	 * till (`LOTTERY_LOCATION_ID`) while it's open. Takes no time.
	 */
	async buyTickets(gameId: number, userId: number, count: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		if (typeof count !== 'number' || !Number.isInteger(count) || count <= 0) {
			throw new GameActionError('Tickets come in whole numbers', 400);
		}
		const shop = getLocation(LOTTERY_LOCATION_ID);
		if (game.locationId !== shop.id) {
			throw new GameActionError(`Lottery tickets are sold at ${shop.name}`, 400);
		}
		if (!isOpenAt(shop, game.hour)) throw new GameActionError(`${shop.name} is closed`, 409);
		const total = cents(count * LOTTERY_TICKET_PRICE);
		if (total > game.money) throw new GameActionError(`${count} tickets cost ${formatMoney(total)}`, 409);
		const drawDay = nextDrawDay(game.day, game.hour);
		const random = () => randomInt(0, 2 ** 32) / 2 ** 32;
		await db.insert(lotteryTickets).values(
			Array.from({ length: count }, () => ({
				gameId,
				drawDay,
				numbers: JSON.stringify(pickNumbers(random)),
				boughtDay: game.day
			}))
		);
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money - total), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated, drawDay };
	}

	/** Tickets for draws not yet settled, and those of the last settled draw. */
	async tickets(gameId: number): Promise<{ pending: TicketView[]; last: { drawDay: number; winning: number[]; tickets: TicketView[] } | null }> {
		const rows = await db.select().from(lotteryTickets).where(eq(lotteryTickets.gameId, gameId));
		const view = (r: (typeof rows)[number]): TicketView => ({
			id: r.id,
			drawDay: r.drawDay,
			numbers: JSON.parse(r.numbers),
			matches: r.matches,
			prize: r.prize
		});
		const pending = rows.filter((r) => r.matches === null).map(view);
		const settled = rows.filter((r) => r.matches !== null);
		const lastDay = settled.reduce((d, r) => Math.max(d, r.drawDay), 0);
		const last = lastDay
			? { drawDay: lastDay, winning: winningNumbers(gameId, lastDay), tickets: settled.filter((r) => r.drawDay === lastDay).map(view) }
			: null;
		return { pending, last };
	}
}

export const marketService = new MarketService();

/** Orders waiting on a price fill as the clock passes the hour they're reached. */
registerCatchUp('market-orders', async (game) => {
	const money = await marketService.fillOrders(game);
	if (money !== null) return { money };
});

/**
 * Market news: big jumps in stocks you hold, since the catch-up last looked,
 * go into the feed with their headline, stamped at the hour they happened.
 */
registerCatchUp('market-news', async (game) => {
	const now = hourIndex(game.day, game.hour);
	const held = await marketService.holdings(game.id);
	for (const row of held) {
		if (row.newsUpTo >= now) continue;
		const stock = getStock(row.ticker);
		if (stock) {
			const { prices, jumps } = priceHistory(game.id, stock, now);
			for (const jump of jumps) {
				if (jump.hour < row.newsUpTo) continue;
				const at = { ...fromHourIndex(jump.hour + 1), minute: 0 };
				await lifeService.log(
					game,
					'market',
					`${jump.headline}. ${stock.ticker} ${percentLabel(jump.change)} to ${priceLabel(roundPrice(prices[jump.hour + 1]))} (you hold ${row.shares}).`,
					jump.up ? 'good' : 'bad',
					at
				);
			}
		}
		await db.update(stockHoldings).set({ newsUpTo: now }).where(eq(stockHoldings.id, row.id));
	}
});

/**
 * The lottery draw: every ticket whose draw has happened is checked against
 * that draw's numbers, prizes paid, and one feed line per draw.
 */
registerCatchUp('lottery', async (game) => {
	const open = await db
		.select()
		.from(lotteryTickets)
		.where(and(eq(lotteryTickets.gameId, game.id), isNull(lotteryTickets.matches)));
	const due = open.filter((t) => isDrawn(t.drawDay, game.day, game.hour));
	if (due.length === 0) return;

	let won = 0;
	const byDraw = new Map<number, typeof due>();
	for (const t of due) byDraw.set(t.drawDay, [...(byDraw.get(t.drawDay) ?? []), t]);
	for (const [drawDay, tickets] of [...byDraw].sort((a, b) => a[0] - b[0])) {
		const winning = winningNumbers(game.id, drawDay);
		let drawWon = 0;
		let best = 0;
		for (const t of tickets) {
			const matches = countMatches(JSON.parse(t.numbers), winning);
			const prize = prizeFor(matches);
			best = Math.max(best, matches);
			drawWon += prize;
			await db.update(lotteryTickets).set({ matches, prize }).where(eq(lotteryTickets.id, t.id));
		}
		won += drawWon;
		const n = tickets.length;
		const what = `${n} ${n === 1 ? 'ticket' : 'tickets'}`;
		const at = { day: drawDay, hour: LOTTERY_DRAW_HOUR, minute: 0 };
		await lifeService.log(
			game,
			'lottery',
			best === 6
				? `JACKPOT! ${winning.join(' ')}: all six on one of your tickets. You won ${formatMoney(drawWon)}.`
				: drawWon > 0
					? `Lottery draw ${winning.join(' ')}: your ${what} won ${formatMoney(drawWon)} (best: ${best} numbers).`
					: `Lottery draw ${winning.join(' ')}: nothing on your ${what}.`,
			drawWon > n * LOTTERY_TICKET_PRICE ? 'good' : drawWon > 0 ? 'neutral' : 'bad',
			at
		);
	}
	if (won > 0) return { money: cents(game.money + won) };
});

