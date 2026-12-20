import { randomInt } from 'node:crypto';
import { db } from '../db';
import { games, blackjackHands, casinoRounds, minesRounds, crashRounds } from '../db/schema';
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import type { BlackjackHand, CasinoRound, CrashRound, Game, MinesRound } from '../db/schema';
import { gameService, GameActionError, type ActionResult } from './gameService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import {
	BLACKJACK_DECKS,
	BLACKJACK_HAND_MINUTES,
	CASINO_FEED_THRESHOLD,
	CASINO_GAMES,
	CASINO_LOCATION_ID,
	CRASH_ROUND_MINUTES,
	DEALER_STANDS_ON,
	HISTORY_PAGE,
	MINES_ROUND_MINUTES,
	MINES_TILES,
	ONLINE_CASINO_NAME,
	OUTCOME_LABEL,
	RANKS,
	REEL_STOPS,
	ROULETTE_NUMBERS,
	ROULETTE_SPIN_MINUTES,
	SLOT_SPIN_MINUTES,
	SLOT_TRIPLES,
	SUITS,
	autoCashoutProblem,
	betProblem,
	blackjackReturn,
	crashMsFor,
	crashMultiplierAt,
	crashPointFor,
	glyphOf,
	handValue,
	isBlackjack,
	minesMultiplier,
	minesProblem,
	parseRouletteBet,
	rouletteBetLabel,
	rouletteColour,
	roulettePayout,
	rouletteWins,
	slotMultiplier,
	symbolAtStop,
	vipStatus,
	vipTitle,
	type BlackjackOutcome,
	type Card,
	type CasinoGame,
	type SlotSymbol
} from '$lib/game/casino';

const cents = (n: number) => Math.round(n * 100) / 100;

/** A blackjack hand as the page sees it: the dealer's hole card hidden until it's over. */
export interface BlackjackView {
	stake: number;
	player: Card[];
	/** The dealer's cards; while you play, the second is null (face down). */
	dealer: (Card | null)[];
	doubled: boolean;
	outcome: BlackjackOutcome | null;
	returned: number | null;
}

export function blackjackView(hand: BlackjackHand | null): BlackjackView | null {
	if (!hand) return null;
	const dealer: Card[] = JSON.parse(hand.dealer);
	return {
		stake: hand.stake,
		player: JSON.parse(hand.player),
		dealer: hand.outcome ? dealer : [dealer[0], null],
		doubled: hand.doubled,
		outcome: hand.outcome,
		returned: hand.returned
	};
}

/** A Mines board as the page sees it: where the mines are only once it's over. */
export interface MinesView {
	stake: number;
	mines: number;
	revealed: number[];
	/** Mine tiles, once it's over; null while you play. */
	layout: number[] | null;
	outcome: 'cashed' | 'boom' | null;
	returned: number | null;
	/** What cashing out pays now, and after one more safe tile (times the stake). */
	multiplier: number;
	next: number;
}

export function minesView(row: MinesRound | null): MinesView | null {
	if (!row) return null;
	const revealed: number[] = JSON.parse(row.revealed);
	return {
		stake: row.stake,
		mines: row.mines,
		revealed,
		layout: row.outcome ? JSON.parse(row.layout) : null,
		outcome: row.outcome,
		returned: row.returned,
		multiplier: minesMultiplier(row.mines, revealed.length),
		next: minesMultiplier(row.mines, revealed.length + 1)
	};
}

/** The rocket as the page sees it: where it blows up only once it's over. */
export interface RocketView {
	stake: number;
	autoCashout: number | null;
	/** Milliseconds since lift-off, by the server's clock when this was made. */
	elapsed: number;
	outcome: 'cashed' | 'crashed' | null;
	cashedAt: number | null;
	returned: number | null;
	/** Where it blew up, once it's over. */
	crashAt: number | null;
}

export function rocketView(row: CrashRound | null): RocketView | null {
	if (!row) return null;
	return {
		stake: row.stake,
		autoCashout: row.autoCashout,
		elapsed: Date.now() - row.startedAt,
		outcome: row.outcome,
		cashedAt: row.cashedAt,
		returned: row.returned,
		crashAt: row.outcome ? row.crashAt : null
	};
}

/** When a flying rocket's round ends by itself (ms after lift-off): the auto cash-out if it comes first, else the blast. */
function rocketEndsAt(row: CrashRound): { ms: number; cashed: boolean } {
	if (row.autoCashout !== null && row.autoCashout <= row.crashAt) return { ms: crashMsFor(row.autoCashout), cashed: true };
	return { ms: crashMsFor(row.crashAt), cashed: false };
}

/** The longest one watch request waits before answering "still flying" (the page asks again). */
const WATCH_MAX_MS = 25_000;

/** A fresh shoe, shuffled with the server's RNG (Fisher-Yates). */
function shuffledShoe(): Card[] {
	const shoe: Card[] = [];
	for (let d = 0; d < BLACKJACK_DECKS; d++) for (const s of SUITS) for (const r of RANKS) shoe.push(`${r}${s}`);
	for (let i = shoe.length - 1; i > 0; i--) {
		const j = randomInt(0, i + 1);
		[shoe[i], shoe[j]] = [shoe[j], shoe[i]];
	}
	return shoe;
}

/** At the Gilded Ace while it's open: at the tables. Anywhere else you're playing online. */
export function atTables(game: Pick<Game, 'locationId' | 'hour'>): boolean {
	return game.locationId === CASINO_LOCATION_ID && isOpenAt(getLocation(CASINO_LOCATION_ID), game.hour);
}

/** Totals for one game (or all of them) over the life's rounds. */
export interface CasinoTally {
	rounds: number;
	staked: number;
	net: number;
	/** The biggest single win (net), 0 if none. */
	best: number;
}

/**
 * The casino: slots, roulette and blackjack, at the Gilded Ace's tables or
 * from anywhere in its phone app (online). All randomness is here, on the
 * server. Each round costs a few minutes through spendTime (you can pass out
 * at the table, or over your phone); the encounter is rolled once per hour of
 * play, not per spin.
 */
class CasinoService {
	/** The game, if you can play: not while you're with someone. */
	private async atTable(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're with someone: finish talking first", 409);
		}
		return game;
	}

	/** "at The Gilded Ace" / "on Gilded Ace Online", for the feed. */
	private where(game: Game): string {
		return atTables(game) ? `at ${getLocation(CASINO_LOCATION_ID).name}` : `on ${ONLINE_CASINO_NAME}`;
	}

	/** Keep a finished round for the app's history, stamped at the game's time now. */
	private async record(game: Game, online: boolean, kind: CasinoGame, stake: number, returned: number, detail: string): Promise<CasinoRound> {
		const before = await this.wagered(game.id);
		const [round] = await db
			.insert(casinoRounds)
			.values({
				gameId: game.id,
				kind,
				stake,
				returned: cents(returned),
				detail,
				online,
				day: game.day,
				hour: game.hour,
				minute: game.minute
			})
			.returning();
		const reached = vipStatus(before + stake).current;
		if (reached.level > vipStatus(before).current.level) {
			await lifeService.log(game, 'casino', `Made ${vipTitle(reached)} at ${getLocation(CASINO_LOCATION_ID).name}.`, 'good');
		}
		return round;
	}

	/** Everything staked in the kept rounds: what VIP levels go by. */
	private async wagered(gameId: number): Promise<number> {
		const [row] = await db
			.select({ staked: sql<number>`coalesce(sum(${casinoRounds.stake}), 0)` })
			.from(casinoRounds)
			.where(eq(casinoRounds.gameId, gameId));
		return row?.staked ?? 0;
	}

	/** The latest rounds, newest first; `before` (a round id) for the page after. */
	async history(gameId: number, before?: number): Promise<{ rounds: CasinoRound[]; more: boolean }> {
		const rows = await db
			.select()
			.from(casinoRounds)
			.where(before ? and(eq(casinoRounds.gameId, gameId), lt(casinoRounds.id, before)) : eq(casinoRounds.gameId, gameId))
			.orderBy(desc(casinoRounds.id))
			.limit(HISTORY_PAGE + 1);
		return {
			rounds: rows.slice(0, HISTORY_PAGE),
			more: rows.length > HISTORY_PAGE
		};
	}

	/** The page of history before round `before`, for the app's "Show more" (null: no such game). */
	async olderRounds(gameId: number, userId: number, before: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (typeof before !== 'number' || !Number.isInteger(before)) throw new GameActionError('Which rounds?', 400);
		return this.history(gameId, before);
	}

	/** Rounds, money staked, net and best win, per game and overall. */
	async stats(gameId: number): Promise<Record<CasinoGame | 'all', CasinoTally>> {
		const rows = await db
			.select({
				kind: casinoRounds.kind,
				rounds: sql<number>`count(*)`,
				staked: sql<number>`coalesce(sum(${casinoRounds.stake}), 0)`,
				net: sql<number>`coalesce(sum(${casinoRounds.returned} - ${casinoRounds.stake}), 0)`,
				best: sql<number>`coalesce(max(${casinoRounds.returned} - ${casinoRounds.stake}), 0)`
			})
			.from(casinoRounds)
			.where(eq(casinoRounds.gameId, gameId))
			.groupBy(casinoRounds.kind);
		const empty = (): CasinoTally => ({
			rounds: 0,
			staked: 0,
			net: 0,
			best: 0
		});
		const out = Object.fromEntries([...CASINO_GAMES, 'all'].map((k) => [k, empty()])) as Record<CasinoGame | 'all', CasinoTally>;
		for (const row of rows) {
			const tally = {
				rounds: row.rounds,
				staked: cents(row.staked),
				net: cents(row.net),
				best: cents(Math.max(0, row.best))
			};
			out[row.kind] = tally;
			out.all = {
				rounds: out.all.rounds + tally.rounds,
				staked: cents(out.all.staked + tally.staked),
				net: cents(out.all.net + tally.net),
				best: Math.max(out.all.best, tally.best)
			};
		}
		return out;
	}

	/**
	 * The clock side of a round: `minutes` pass (needs move, you may pass out),
	 * `money` changes by `delta`, the casino tally by `net`. Crossing into a new
	 * hour counts as a stretch at the tables: whoever was here moves on and the
	 * encounter is rolled ('gambled'). Within the hour it's left as it is.
	 */
	private async round(game: Game, userId: number, minutes: number, delta: number, net: number): Promise<ActionResult> {
		const spent = spendTime(game, minutes);
		const newHour = spent.set.hour !== game.hour || spent.set.day !== game.day;
		const encounter =
			spent.passedOut !== null
				? NO_ENCOUNTER
				: newHour
					? await encounterService.roll(userId, game.id, game.locationId, atTables(game) ? 'gambled' : 'gambled:online', spent.set)
					: {};
		const [updated] = await db
			.update(games)
			.set({
				money: cents(game.money + delta),
				casinoNet: cents(game.casinoNet + net),
				...encounter,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		if (newHour) gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return {
			game: await lifeService.catchUp(updated, userId),
			passedOut: spent.passedOut
		};
	}

	private checkBet(game: Game, kind: CasinoGame, bet: unknown): number {
		const problem = betProblem(kind, bet, game.money);
		if (problem) throw new GameActionError(problem, problem.startsWith("You don't") ? 409 : 400);
		return bet as number;
	}

	/** A round worth telling: a big win or loss, or the top of the paytable. */
	private async maybeLog(game: Game, net: number, text: string, always = false) {
		if (always || Math.abs(net) >= CASINO_FEED_THRESHOLD) {
			await lifeService.log(game, 'casino', text, net > 0 ? 'good' : net < 0 ? 'bad' : 'neutral');
		}
	}

	/** One spin of the three reels. */
	async spinSlots(gameId: number, userId: number, bet: unknown) {
		const game = await this.atTable(gameId, userId);
		if (!game) return null;
		const stake = this.checkBet(game, 'slots', bet);
		const line: SlotSymbol[] = [0, 1, 2].map(() => symbolAtStop(randomInt(0, REEL_STOPS)));
		const multiplier = slotMultiplier(line);
		const payout = stake * multiplier;
		const net = payout - stake;
		const online = !atTables(game);
		const result = await this.round(game, userId, SLOT_SPIN_MINUTES, net, net);
		const round = await this.record(result.game, online, 'slots', stake, payout, line.map(glyphOf).join(' '));
		const top = line[0] === line[1] && line[1] === line[2] && SLOT_TRIPLES[line[0]] >= SLOT_TRIPLES.star;
		await this.maybeLog(
			result.game,
			net,
			`Hit ${line.map(glyphOf).join(' ')} on the slots ${this.where(game)}: ${formatMoney(payout)} on a ${formatMoney(stake)} spin.`,
			top
		);
		return { ...result, line, multiplier, payout, net, round };
	}

	/** One spin of the wheel, one bet on it. */
	async spinRoulette(gameId: number, userId: number, bet: unknown, rawPick: unknown) {
		const game = await this.atTable(gameId, userId);
		if (!game) return null;
		const pick = parseRouletteBet(rawPick);
		if (!pick) throw new GameActionError('No such bet', 400);
		const stake = this.checkBet(game, 'roulette', bet);
		const number = randomInt(0, ROULETTE_NUMBERS);
		const won = rouletteWins(pick, number);
		const payout = won ? stake * (roulettePayout(pick) + 1) : 0;
		const net = payout - stake;
		const online = !atTables(game);
		const result = await this.round(game, userId, ROULETTE_SPIN_MINUTES, net, net);
		const round = await this.record(
			result.game,
			online,
			'roulette',
			stake,
			payout,
			`${number} ${rouletteColour(number)} · on ${rouletteBetLabel(pick)}`
		);
		await this.maybeLog(
			result.game,
			net,
			won
				? `${number} came up on the roulette wheel ${this.where(game)}: ${formatMoney(payout)} back on ${formatMoney(stake)} on ${rouletteBetLabel(pick)}.`
				: `${number} came up on the roulette wheel ${this.where(game)}: lost ${formatMoney(stake)} on ${rouletteBetLabel(pick)}.`
		);
		return { ...result, number, won, payout, net, round };
	}

	async currentHand(gameId: number): Promise<BlackjackHand | null> {
		const [hand] = await db.select().from(blackjackHands).where(eq(blackjackHands.gameId, gameId));
		return hand ?? null;
	}

	/**
	 * Deal a hand: the stake is taken and BLACKJACK_HAND_MINUTES pass. Naturals
	 * settle at once (the dealer peeks). Not while a hand is being played.
	 */
	async deal(gameId: number, userId: number, bet: unknown) {
		const game = await this.atTable(gameId, userId);
		if (!game) return null;
		const existing = await this.currentHand(gameId);
		if (existing && !existing.outcome) throw new GameActionError('Finish the hand on the table first', 409);
		const stake = this.checkBet(game, 'blackjack', bet);

		const shoe = shuffledShoe();
		const player = [shoe.pop()!, shoe.pop()!];
		const dealer = [shoe.pop()!, shoe.pop()!];
		const hand = {
			gameId,
			stake,
			shoe: JSON.stringify(shoe),
			player: JSON.stringify(player),
			dealer: JSON.stringify(dealer),
			doubled: false,
			outcome: null,
			returned: null
		};
		await db.delete(blackjackHands).where(eq(blackjackHands.gameId, gameId));
		await db.insert(blackjackHands).values(hand);

		const result = await this.round(game, userId, BLACKJACK_HAND_MINUTES, -stake, -stake);
		const natural = isBlackjack(player) || isBlackjack(dealer);
		if (natural) {
			const outcome: BlackjackOutcome = isBlackjack(player) ? (isBlackjack(dealer) ? 'push' : 'blackjack') : 'dealer_blackjack';
			return this.settle(result.game, { ...hand, outcome: null, returned: null }, player, dealer, shoe, outcome, result.passedOut);
		}
		// Passed out at the table: you stand where you are, and wake to the result
		if (result.passedOut !== null) {
			const settled = await this.dealerPlays(result.game, { ...hand, outcome: null, returned: null }, player, dealer, shoe);
			return { ...settled, passedOut: result.passedOut };
		}
		return { ...result, hand: blackjackView(await this.currentHand(gameId)) };
	}

	/** The hand in play, or a 409. Takes no time: the hand's minutes were spent dealing. */
	private async inPlay(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const hand = await this.currentHand(gameId);
		if (!hand || hand.outcome) throw new GameActionError('No hand in play: deal first', 409);
		return {
			game,
			hand,
			player: JSON.parse(hand.player) as Card[],
			dealer: JSON.parse(hand.dealer) as Card[],
			shoe: JSON.parse(hand.shoe) as Card[]
		};
	}

	async hit(gameId: number, userId: number) {
		const play = await this.inPlay(gameId, userId);
		if (!play) return null;
		const { game, hand, player, dealer, shoe } = play;
		player.push(shoe.pop()!);
		if (handValue(player).total > 21) return this.settle(game, hand, player, dealer, shoe, 'bust');
		if (handValue(player).total === 21) return this.dealerPlays(game, hand, player, dealer, shoe);
		await db
			.update(blackjackHands)
			.set({ player: JSON.stringify(player), shoe: JSON.stringify(shoe) })
			.where(eq(blackjackHands.gameId, gameId));
		return {
			game,
			passedOut: null,
			hand: blackjackView(await this.currentHand(gameId))
		};
	}

	async stand(gameId: number, userId: number) {
		const play = await this.inPlay(gameId, userId);
		if (!play) return null;
		return this.dealerPlays(play.game, play.hand, play.player, play.dealer, play.shoe);
	}

	/** Double the stake on your first two cards, take exactly one more, and stand. */
	async double(gameId: number, userId: number) {
		const play = await this.inPlay(gameId, userId);
		if (!play) return null;
		const { game, hand, player, dealer, shoe } = play;
		if (player.length !== 2) throw new GameActionError('You can only double on your first two cards', 409);
		if (game.money < hand.stake) throw new GameActionError(`Doubling needs another ${formatMoney(hand.stake)}`, 409);
		const [paid] = await db
			.update(games)
			.set({
				money: cents(game.money - hand.stake),
				casinoNet: cents(game.casinoNet - hand.stake),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		const doubled = { ...hand, stake: hand.stake * 2, doubled: true };
		await db.update(blackjackHands).set({ stake: doubled.stake, doubled: true }).where(eq(blackjackHands.gameId, gameId));
		player.push(shoe.pop()!);
		if (handValue(player).total > 21) return this.settle(paid, doubled, player, dealer, shoe, 'bust');
		return this.dealerPlays(paid, doubled, player, dealer, shoe);
	}

	/** The dealer draws to DEALER_STANDS_ON, then the hands are compared. */
	private async dealerPlays(game: Game, hand: BlackjackHand, player: Card[], dealer: Card[], shoe: Card[]) {
		while (handValue(dealer).total < DEALER_STANDS_ON) dealer.push(shoe.pop()!);
		const mine = handValue(player).total;
		const theirs = handValue(dealer).total;
		const outcome: BlackjackOutcome = theirs > 21 || mine > theirs ? 'win' : mine === theirs ? 'push' : 'lose';
		return this.settle(game, hand, player, dealer, shoe, outcome);
	}

	/** Pay out a finished hand and keep it on the table to show. */
	private async settle(
		game: Game,
		hand: BlackjackHand,
		player: Card[],
		dealer: Card[],
		shoe: Card[],
		outcome: BlackjackOutcome,
		passedOut: number | null = null
	) {
		const returned = cents(blackjackReturn(outcome, hand.stake));
		await db
			.update(blackjackHands)
			.set({
				player: JSON.stringify(player),
				dealer: JSON.stringify(dealer),
				shoe: JSON.stringify(shoe),
				outcome,
				returned
			})
			.where(eq(blackjackHands.gameId, game.id));
		let updated = game;
		if (returned > 0) {
			[updated] = await db
				.update(games)
				.set({
					money: cents(game.money + returned),
					casinoNet: cents(game.casinoNet + returned),
					updatedAt: new Date()
				})
				.where(eq(games.id, game.id))
				.returning();
		}
		const net = returned - hand.stake;
		const round = await this.record(
			updated,
			!atTables(updated),
			'blackjack',
			hand.stake,
			returned,
			`${OUTCOME_LABEL[outcome]} · ${handValue(player).total} v ${handValue(dealer).total}${hand.doubled ? ' · doubled' : ''}`
		);
		await this.maybeLog(
			updated,
			net,
			net > 0
				? `Won ${formatMoney(net)} on a hand of blackjack ${this.where(updated)} (${formatMoney(hand.stake)} staked${outcome === 'blackjack' ? ', a natural' : ''}).`
				: `Lost ${formatMoney(hand.stake)} on a hand of blackjack ${this.where(updated)}.`
		);
		return {
			game: updated,
			passedOut,
			hand: blackjackView(await this.currentHand(game.id)),
			round
		};
	}

	/** Pay `returned` into the life (an increment, so a round settled late doesn't overwrite what changed since). */
	private async payOut(gameId: number, returned: number): Promise<Game> {
		const [updated] = await db
			.update(games)
			.set({
				money: sql`round(${games.money} + ${returned}, 2)`,
				casinoNet: sql`round(${games.casinoNet} + ${returned}, 2)`,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		return updated;
	}

	// ── Mines ──

	async currentMines(gameId: number): Promise<MinesRound | null> {
		const [row] = await db.select().from(minesRounds).where(eq(minesRounds.gameId, gameId));
		return row ?? null;
	}

	/** A new board: the stake is taken, MINES_ROUND_MINUTES pass, and the mines are hidden. */
	async startMines(gameId: number, userId: number, bet: unknown, mines: unknown) {
		const game = await this.atTable(gameId, userId);
		if (!game) return null;
		const existing = await this.currentMines(gameId);
		if (existing && !existing.outcome) throw new GameActionError('Finish the board you have first', 409);
		const problem = minesProblem(mines);
		if (problem) throw new GameActionError(problem, 400);
		const stake = this.checkBet(game, 'mines', bet);
		const tiles = Array.from({ length: MINES_TILES }, (_, i) => i);
		for (let i = tiles.length - 1; i > 0; i--) {
			const j = randomInt(0, i + 1);
			[tiles[i], tiles[j]] = [tiles[j], tiles[i]];
		}
		await db.delete(minesRounds).where(eq(minesRounds.gameId, gameId));
		await db.insert(minesRounds).values({
			gameId,
			stake,
			mines: mines as number,
			layout: JSON.stringify(tiles.slice(0, mines as number).sort((a, b) => a - b)),
			revealed: '[]'
		});
		const result = await this.round(game, userId, MINES_ROUND_MINUTES, -stake, -stake);
		return { ...result, board: minesView(await this.currentMines(gameId)) };
	}

	/** The board being played, or a 409. Turning tiles takes no time: the round's minutes were spent starting it. */
	private async openBoard(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const row = await this.currentMines(gameId);
		if (!row || row.outcome) throw new GameActionError('No board in play: start one first', 409);
		return { game, row, revealed: JSON.parse(row.revealed) as number[], layout: JSON.parse(row.layout) as number[] };
	}

	/** Turn a tile: a mine ends it, a gem raises the payout. Clearing every gem cashes out by itself. */
	async revealMine(gameId: number, userId: number, tile: unknown) {
		const board = await this.openBoard(gameId, userId);
		if (!board) return null;
		const { game, row, revealed, layout } = board;
		if (typeof tile !== 'number' || !Number.isInteger(tile) || tile < 0 || tile >= MINES_TILES) throw new GameActionError('No such tile', 400);
		if (revealed.includes(tile)) throw new GameActionError('Already turned over', 409);
		if (layout.includes(tile)) return this.settleMines(game, row, revealed, tile);
		revealed.push(tile);
		if (revealed.length === MINES_TILES - row.mines) return this.settleMines(game, row, revealed, null);
		await db
			.update(minesRounds)
			.set({ revealed: JSON.stringify(revealed) })
			.where(eq(minesRounds.gameId, gameId));
		return { game, passedOut: null, board: minesView(await this.currentMines(gameId)) };
	}

	async cashMines(gameId: number, userId: number) {
		const board = await this.openBoard(gameId, userId);
		if (!board) return null;
		if (board.revealed.length === 0) throw new GameActionError('Turn over at least one tile first', 409);
		return this.settleMines(board.game, board.row, board.revealed, null);
	}

	/** End a board: `boom` is the mine tile you hit, or null to cash out at the current multiplier. */
	private async settleMines(game: Game, row: MinesRound, revealed: number[], boom: number | null) {
		const multiplier = minesMultiplier(row.mines, revealed.length);
		const returned = boom === null ? cents(row.stake * multiplier) : 0;
		const [done] = await db
			.update(minesRounds)
			.set({ revealed: JSON.stringify(boom === null ? revealed : [...revealed, boom]), outcome: boom === null ? 'cashed' : 'boom', returned })
			.where(and(eq(minesRounds.gameId, game.id), isNull(minesRounds.outcome)))
			.returning();
		if (!done) throw new GameActionError('That board is already over', 409);
		const updated = returned > 0 ? await this.payOut(game.id, returned) : game;
		const net = cents(returned - row.stake);
		const safe = `${revealed.length} ${revealed.length === 1 ? 'gem' : 'gems'}`;
		const round = await this.record(
			updated,
			!atTables(updated),
			'mines',
			row.stake,
			returned,
			boom === null ? `Cashed out at ${multiplier}× · ${safe} · ${row.mines} mines` : `Boom after ${safe} · ${row.mines} mines`
		);
		await this.maybeLog(
			updated,
			net,
			boom === null
				? `Cashed out ${formatMoney(returned)} on Mines ${this.where(updated)} (${multiplier}× on ${formatMoney(row.stake)}).`
				: `Hit a mine ${this.where(updated)}: lost ${formatMoney(row.stake)}.`
		);
		return { game: updated, passedOut: null, board: minesView(done), round };
	}

	// ── The rocket ──

	async currentRocket(gameId: number): Promise<CrashRound | null> {
		const [row] = await db.select().from(crashRounds).where(eq(crashRounds.gameId, gameId));
		return row ?? null;
	}

	/**
	 * The life's rocket, settled first if its round has run out while nobody
	 * was watching (it blew up, or reached the auto cash-out). Returns the
	 * settlement too when this call made it.
	 */
	async rocketNow(gameId: number) {
		const row = await this.currentRocket(gameId);
		if (!row || row.outcome) return { row, settled: null };
		const end = rocketEndsAt(row);
		if (Date.now() - row.startedAt < end.ms) return { row, settled: null };
		const settled = await this.settleRocket(gameId, end.cashed ? row.autoCashout! : null);
		return { row: (await this.currentRocket(gameId)) ?? row, settled };
	}

	/** Lift off: the stake is taken, CRASH_ROUND_MINUTES pass, and the multiplier starts climbing in real time. */
	async launchRocket(gameId: number, userId: number, bet: unknown, auto: unknown) {
		const game = await this.atTable(gameId, userId);
		if (!game) return null;
		const { row } = await this.rocketNow(gameId);
		if (row && !row.outcome) throw new GameActionError('Your rocket is still flying', 409);
		const problem = autoCashoutProblem(auto);
		if (problem) throw new GameActionError(problem, 400);
		const stake = this.checkBet(game, 'crash', bet);
		// A uniform draw in [0, 1) from 47 random bits (randomInt's range tops out just under 2^48)
		const crashAt = crashPointFor(randomInt(0, 2 ** 47) / 2 ** 47);
		await db.delete(crashRounds).where(eq(crashRounds.gameId, gameId));
		await db.insert(crashRounds).values({
			gameId,
			stake,
			crashAt,
			startedAt: Date.now(),
			autoCashout: typeof auto === 'number' ? Math.floor(auto * 100) / 100 : null
		});
		const result = await this.round(game, userId, CRASH_ROUND_MINUTES, -stake, -stake);
		return { ...result, rocket: rocketView(await this.currentRocket(gameId)) };
	}

	/**
	 * Wait for the rocket's round to end by itself (the blast, or the auto
	 * cash-out), up to WATCH_MAX_MS, then say where it stands. The page keeps
	 * one of these open while it flies; cashing out is a separate request.
	 */
	async watchRocket(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const row = await this.currentRocket(gameId);
		if (!row) throw new GameActionError('No rocket: launch one first', 409);
		if (!row.outcome) {
			const wait = rocketEndsAt(row).ms - (Date.now() - row.startedAt);
			if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, WATCH_MAX_MS) + 5));
		}
		const now = await this.rocketNow(gameId);
		if (now.settled) return now.settled;
		return {
			game: (await gameService.getGameById(gameId, userId)) ?? game,
			passedOut: null,
			rocket: rocketView(now.row)
		};
	}

	/** Cash out at the multiplier now, if it hasn't blown up yet (judged by the server's clock). */
	async cashRocket(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const now = await this.rocketNow(gameId);
		if (now.settled) return now.settled;
		const row = now.row;
		if (!row || row.outcome) throw new GameActionError('No rocket in the air', 409);
		return this.settleRocket(gameId, crashMultiplierAt(Date.now() - row.startedAt));
	}

	/** End a flight: cashed out at `at` (times the stake), or null for the blast. Only once (compare-and-set). */
	private async settleRocket(gameId: number, at: number | null) {
		const row = await this.currentRocket(gameId);
		if (!row) throw new GameActionError('No rocket: launch one first', 409);
		const returned = at === null ? 0 : cents(row.stake * at);
		const [done] = await db
			.update(crashRounds)
			.set({ outcome: at === null ? 'crashed' : 'cashed', cashedAt: at, returned })
			.where(and(eq(crashRounds.gameId, gameId), isNull(crashRounds.outcome)))
			.returning();
		if (!done) throw new GameActionError('That flight is already over', 409);
		const [game] = await db.select().from(games).where(eq(games.id, gameId));
		const updated = returned > 0 ? await this.payOut(gameId, returned) : game;
		const net = cents(returned - row.stake);
		const round = await this.record(
			updated,
			!atTables(updated),
			'crash',
			row.stake,
			returned,
			at === null ? `Blew up at ${row.crashAt}×` : `Cashed out at ${at}× · blew up at ${row.crashAt}×`
		);
		await this.maybeLog(
			updated,
			net,
			at === null
				? `The rocket blew up at ${row.crashAt}× ${this.where(updated)}: lost ${formatMoney(row.stake)}.`
				: `Cashed out the rocket at ${at}× ${this.where(updated)}: ${formatMoney(returned)} on ${formatMoney(row.stake)}.`
		);
		return { game: updated, passedOut: null, rocket: rocketView(done), round };
	}
}

export const casinoService = new CasinoService();
