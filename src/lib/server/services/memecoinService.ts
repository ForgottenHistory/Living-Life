import { db } from '../db';
import { games, memecoinBags } from '../db/schema';
import { and, eq, gt } from 'drizzle-orm';
import type { Game, MemecoinBag } from '../db/schema';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { formatMoney } from '$lib/game/money';
import {
	HOPIUM_FEED_THRESHOLD,
	buyQuote,
	coinAt,
	compactMoney,
	fromHopiumMinute,
	hopiumMinute,
	mcapAt,
	priceOf,
	sellQuote,
	type Coin
} from '$lib/game/memecoins';

const cents = (n: number) => Math.round(n * 100) / 100;

// Read directly rather than through gameService: this module registers a
// catch-up, and gameService imports catchUps.ts, which imports this.
async function getGame(gameId: number, userId: number): Promise<Game | null> {
	const [game] = await db
		.select()
		.from(games)
		.where(and(eq(games.id, gameId), eq(games.userId, userId)))
		.limit(1);
	return game ?? null;
}

/** The game's clock as a Hopium minute. */
function nowOf(game: Pick<Game, 'day' | 'hour' | 'minute'>): number {
	return hopiumMinute(game.day, game.hour, game.minute);
}

export interface BagView {
	coinId: number;
	tokens: number;
	invested: number;
	returned: number;
	/** What selling it all would bring now, after slippage and the fee. */
	value: number;
	/** value + returned − invested. */
	gain: number;
	firstBought: number;
}

/**
 * Hopium, the meme coin launchpad (`$lib/game/memecoins.ts`): buy any coin
 * that's launched with dollars, sell any share of a bag. From anywhere, any
 * time, no time taken. Coins are computed from the life; only bags are stored.
 */
class MemecoinService {
	async bags(gameId: number): Promise<MemecoinBag[]> {
		return db.select().from(memecoinBags).where(eq(memecoinBags.gameId, gameId));
	}

	/** Every bag, held or sold out, priced at the game's time. */
	async view(game: Game): Promise<{ bags: BagView[]; value: number; gain: number }> {
		const now = nowOf(game);
		const bags = (await this.bags(game.id)).map((row) => {
			const coin = coinAt(game.id, row.coinId, game.cityName);
			const mcap = coin ? (mcapAt(game.id, coin, now) ?? 0) : 0;
			const value = row.tokens > 0 && mcap > 0 ? cents(sellQuote(mcap, row.tokens).dollars) : 0;
			return {
				coinId: row.coinId,
				tokens: row.tokens,
				invested: row.invested,
				returned: row.returned,
				value,
				gain: cents(value + row.returned - row.invested),
				firstBought: row.firstBought
			};
		});
		const held = bags.filter((b) => b.tokens > 0);
		return {
			bags,
			value: cents(held.reduce((s, b) => s + b.value, 0)),
			gain: cents(bags.reduce((s, b) => s + b.gain, 0))
		};
	}

	/** What your bags are worth now (for net worth). */
	async value(game: Game): Promise<number> {
		return (await this.view(game)).value;
	}

	/** The coin, launched by now, with its market cap now; or a 4xx. */
	private live(game: Game, coinId: unknown): { coin: Coin; mcap: number; now: number } {
		const coin = typeof coinId === 'number' ? coinAt(game.id, coinId, game.cityName) : null;
		const now = nowOf(game);
		const mcap = coin ? mcapAt(game.id, coin, now) : null;
		if (!coin || mcap === null) throw new GameActionError('No such coin', 400);
		return { coin, mcap, now };
	}

	/** Ape in with `amount` dollars at the market cap now. Takes no time. */
	async buy(gameId: number, userId: number, coinId: unknown, amount: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) {
			throw new GameActionError('How much do you want to put in?', 400);
		}
		const dollars = cents(amount);
		if (dollars < 0.01) throw new GameActionError('How much do you want to put in?', 400);
		if (dollars > game.money) {
			throw new GameActionError(`You have ${formatMoney(game.money)}`, 409);
		}
		const { coin, mcap, now } = this.live(game, coinId);
		const quote = buyQuote(mcap, dollars);
		const row = await this.row(gameId, coin.id);
		if (row) {
			await db
				.update(memecoinBags)
				.set({ tokens: row.tokens + quote.tokens, invested: cents(row.invested + dollars) })
				.where(eq(memecoinBags.id, row.id));
		} else {
			await db
				.insert(memecoinBags)
				.values({ gameId, coinId: coin.id, tokens: quote.tokens, invested: dollars, firstBought: now, checkedTo: now });
		}
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money - dollars), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated, tokens: quote.tokens, avgPrice: quote.avgPrice, impact: quote.impact, mcap };
	}

	private async row(gameId: number, coinId: number): Promise<MemecoinBag | null> {
		const [row] = await db
			.select()
			.from(memecoinBags)
			.where(and(eq(memecoinBags.gameId, gameId), eq(memecoinBags.coinId, coinId)));
		return row ?? null;
	}

	/** Sell `percent` (1-100) of your bag at the market cap now. Takes no time. */
	async sell(gameId: number, userId: number, coinId: unknown, percent: unknown) {
		const game = await getGame(gameId, userId);
		if (!game) return null;
		if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 0 || percent > 100) {
			throw new GameActionError('Sell between 1% and 100% of your bag', 400);
		}
		const { coin, mcap } = this.live(game, coinId);
		const row = await this.row(gameId, coin.id);
		if (!row || row.tokens <= 0) throw new GameActionError(`You don't hold any $${coin.ticker}`, 409);
		const tokens = percent >= 100 ? row.tokens : row.tokens * (percent / 100);
		const quote = sellQuote(mcap, tokens);
		const dollars = cents(quote.dollars);
		await db
			.update(memecoinBags)
			.set({ tokens: percent >= 100 ? 0 : row.tokens - tokens, returned: cents(row.returned + dollars) })
			.where(eq(memecoinBags.id, row.id));
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money + dollars), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		// Selling out settles the bag: everything it returned against everything put in
		const soldOut = percent >= 100;
		const gain = cents(row.returned + dollars - row.invested);
		if (soldOut && Math.abs(gain) >= HOPIUM_FEED_THRESHOLD) {
			await lifeService.log(
				updated,
				'hopium',
				gain > 0
					? `Sold out of $${coin.ticker} on Hopium: ${formatMoney(gain)} profit on ${formatMoney(row.invested)} put in.`
					: `Sold out of $${coin.ticker} on Hopium: a ${formatMoney(-gain)} loss on ${formatMoney(row.invested)} put in.`,
				gain > 0 ? 'good' : 'bad'
			);
		}
		return { game: updated, dollars, avgPrice: quote.avgPrice, impact: quote.impact, soldOut, gain };
	}
}

export const memecoinService = new MemecoinService();

/**
 * What happened to coins you're holding since you last looked: the dev
 * rugging it, or it ascending off the curve. One feed line each, stamped when
 * it happened.
 */
registerCatchUp('hopium', async (game) => {
	const now = nowOf(game);
	const held = await db
		.select()
		.from(memecoinBags)
		.where(and(eq(memecoinBags.gameId, game.id), gt(memecoinBags.tokens, 0)));
	for (const row of held) {
		if (row.checkedTo >= now) continue;
		const coin = coinAt(game.id, row.coinId, game.cityName);
		if (coin) {
			const events: { age: number | null; say: (before: number, after: number) => string; tone: 'good' | 'bad' }[] = [
				{
					age: coin.rugAge,
					tone: 'bad',
					say: (before, after) =>
						`$${coin.ticker} got rugged: the dev dumped their whole bag. Yours went from ${formatMoney(cents(before))} to ${formatMoney(cents(after))}.`
				},
				{
					age: coin.ascendAge,
					tone: 'good',
					say: (_before, after) =>
						`$${coin.ticker} ascended off the Hopium curve at ${compactMoney(mcapAt(game.id, coin, coin.launch + (coin.ascendAge ?? 0)) ?? 0)}. Your bag is worth ${formatMoney(cents(after))}.`
				}
			];
			for (const event of events) {
				if (event.age === null) continue;
				const at = coin.launch + Math.ceil(event.age);
				if (at <= row.checkedTo || at > now || at < row.firstBought) continue;
				const worth = (t: number) => row.tokens * priceOf(mcapAt(game.id, coin, t) ?? 0);
				await lifeService.log(game, 'hopium', event.say(worth(at - 2), worth(at)), event.tone, fromHopiumMinute(at));
			}
		}
		await db.update(memecoinBags).set({ checkedTo: now }).where(eq(memecoinBags.id, row.id));
	}
});
