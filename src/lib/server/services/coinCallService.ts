import { db } from '../db';
import { undertowTies } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { CALLERS, CALL_LISTED, RECORD_MINUTES, SETTLES_AFTER, TIE_BUY, TIE_LEVELS, callResult, callsBy, getCaller, tieLevel } from '$lib/game/coinCalls';
import { hopiumMinute, mcapAt, rugged } from '$lib/game/memecoins';

/** A call that has reached you. */
export interface HeardCall {
	id: string;
	caller: string;
	coinId: number;
	name: string;
	ticker: string;
	emoji: string;
	line: string;
	/** Minutes since they said it to their friends. */
	age: number;
	/** Market cap when they said it, and now. */
	then: number;
	now: number;
	rugged: boolean;
}

/**
 * The coin callers on Undertow (`$lib/game/coinCalls.ts`): what they've said
 * that has reached you, how their calls turned out, and how well they know
 * you. Only the last is stored; it moves with jobs and purchases.
 */
class CoinCallService {
	private async points(gameId: number): Promise<Map<string, number>> {
		const rows = await db.select().from(undertowTies).where(eq(undertowTies.gameId, gameId));
		return new Map(rows.map((r) => [r.handle, r.points]));
	}

	/** Undertow's Coins tab. A caller's kind and a call you haven't heard yet never leave the server. */
	async view(game: Game) {
		const now = hopiumMinute(game.day, game.hour, game.minute);
		const points = await this.points(game.id);
		const heard: HeardCall[] = [];
		const callers = CALLERS.map((caller) => {
			const has = points.get(caller.handle) ?? 0;
			const level = tieLevel(has);
			const heardUpTo = now - TIE_LEVELS[level].heardAfter;
			const calls = callsBy(game.id, caller, now - CALL_LISTED, heardUpTo, game.cityName).map((call): HeardCall => ({
				id: call.id,
				caller: caller.handle,
				coinId: call.coin.id,
				name: call.coin.name,
				ticker: call.coin.ticker,
				emoji: call.coin.emoji,
				line: call.line,
				age: now - call.at,
				then: call.mcap,
				now: mcapAt(game.id, call.coin, now) ?? 0,
				rugged: rugged(call.coin, now)
			}));
			heard.push(...calls);
			const record = callsBy(game.id, caller, now - RECORD_MINUTES, now - SETTLES_AFTER, game.cityName).map((call) => ({
				id: call.id,
				ticker: call.coin.ticker,
				...callResult(game.id, call)
			}));
			return {
				handle: caller.handle,
				about: caller.about,
				tie: TIE_LEVELS[level].label,
				heardAfter: TIE_LEVELS[level].heardAfter,
				points: has,
				next: TIE_LEVELS[level + 1] ? { label: TIE_LEVELS[level + 1].label, min: TIE_LEVELS[level + 1].min } : null,
				record
			};
		});
		return { callers, calls: heard.sort((a, b) => a.age - b.age) };
	}

	/** They think better, or worse, of you. Nothing for handles that don't trade coins. */
	async know(gameId: number, handle: string, points: number): Promise<void> {
		if (!getCaller(handle)) return;
		const has = (await this.points(gameId)).get(handle) ?? 0;
		const next = Math.max(0, has + points);
		await db
			.insert(undertowTies)
			.values({ gameId, handle, points: next })
			.onConflictDoUpdate({ target: [undertowTies.gameId, undertowTies.handle], set: { points: next } });
	}

	/** You bought something from them. Counts once a day. */
	async bought(game: Game, handle: string): Promise<void> {
		if (!getCaller(handle)) return;
		const mine = and(eq(undertowTies.gameId, game.id), eq(undertowTies.handle, handle));
		const [row] = await db.select().from(undertowTies).where(mine).limit(1);
		if (row?.boughtDay === game.day) return;
		await this.know(game.id, handle, TIE_BUY);
		await db.update(undertowTies).set({ boughtDay: game.day }).where(mine);
	}
}

export const coinCallService = new CoinCallService();

export type CoinCallsView = Awaited<ReturnType<CoinCallService['view']>>;
