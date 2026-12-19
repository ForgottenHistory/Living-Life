import { randomInt } from 'node:crypto';
import { db } from '../db';
import { games, blackjackHands } from '../db/schema';
import { eq } from 'drizzle-orm';
import type { BlackjackHand, Game } from '../db/schema';
import { gameService, GameActionError, type ActionResult } from './gameService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt, hoursLabel } from '$lib/game/city';
import {
	BLACKJACK_DECKS,
	BLACKJACK_HAND_MINUTES,
	CASINO_FEED_THRESHOLD,
	CASINO_LOCATION_ID,
	DEALER_STANDS_ON,
	RANKS,
	REEL_STOPS,
	ROULETTE_NUMBERS,
	ROULETTE_SPIN_MINUTES,
	SLOT_SPIN_MINUTES,
	SLOT_TRIPLES,
	SUITS,
	betProblem,
	blackjackReturn,
	glyphOf,
	handValue,
	isBlackjack,
	parseRouletteBet,
	rouletteBetLabel,
	roulettePayout,
	rouletteWins,
	slotMultiplier,
	symbolAtStop,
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

/**
 * The casino: slots, roulette and blackjack, played only at the casino while
 * it's open. All randomness is here, on the server. Each round costs a few
 * minutes through spendTime (you can pass out at the table); the encounter is
 * rolled once per hour at the tables, not per spin.
 */
class CasinoService {
	/** The game, if you can play: at the casino, open, not with someone. */
	private async atTable(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const casino = getLocation(CASINO_LOCATION_ID);
		if (game.locationId !== CASINO_LOCATION_ID) throw new GameActionError(`You need to be at ${casino.name}`, 400);
		if (!isOpenAt(casino, game.hour)) throw new GameActionError(`${casino.name} is closed (open ${hoursLabel(casino)})`, 409);
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're with someone: finish talking first", 409);
		}
		return game;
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
					? await encounterService.roll(userId, game.id, game.locationId, 'gambled', spent.set)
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
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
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
		const result = await this.round(game, userId, SLOT_SPIN_MINUTES, net, net);
		const top = line[0] === line[1] && line[1] === line[2] && SLOT_TRIPLES[line[0]] >= SLOT_TRIPLES.star;
		await this.maybeLog(
			result.game,
			net,
			`Hit ${line.map(glyphOf).join(' ')} on the slots at ${getLocation(CASINO_LOCATION_ID).name}: ${formatMoney(payout)} on a ${formatMoney(stake)} spin.`,
			top
		);
		return { ...result, line, multiplier, payout, net };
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
		const result = await this.round(game, userId, ROULETTE_SPIN_MINUTES, net, net);
		await this.maybeLog(
			result.game,
			net,
			won
				? `${number} came up at the roulette wheel: ${formatMoney(payout)} back on ${formatMoney(stake)} on ${rouletteBetLabel(pick)}.`
				: `${number} came up at the roulette wheel: lost ${formatMoney(stake)} on ${rouletteBetLabel(pick)}.`
		);
		return { ...result, number, won, payout, net };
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
		const hand = { gameId, stake, shoe: JSON.stringify(shoe), player: JSON.stringify(player), dealer: JSON.stringify(dealer), doubled: false, outcome: null, returned: null };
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
		return { game, hand, player: JSON.parse(hand.player) as Card[], dealer: JSON.parse(hand.dealer) as Card[], shoe: JSON.parse(hand.shoe) as Card[] };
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
		return { game, passedOut: null, hand: blackjackView(await this.currentHand(gameId)) };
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
			.set({ money: cents(game.money - hand.stake), casinoNet: cents(game.casinoNet - hand.stake), updatedAt: new Date() })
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
			.set({ player: JSON.stringify(player), dealer: JSON.stringify(dealer), shoe: JSON.stringify(shoe), outcome, returned })
			.where(eq(blackjackHands.gameId, game.id));
		let updated = game;
		if (returned > 0) {
			[updated] = await db
				.update(games)
				.set({ money: cents(game.money + returned), casinoNet: cents(game.casinoNet + returned), updatedAt: new Date() })
				.where(eq(games.id, game.id))
				.returning();
		}
		const net = returned - hand.stake;
		await this.maybeLog(
			updated,
			net,
			net > 0
				? `Won ${formatMoney(net)} on a hand of blackjack (${formatMoney(hand.stake)} staked${outcome === 'blackjack' ? ', a natural' : ''}).`
				: `Lost ${formatMoney(hand.stake)} on a hand of blackjack.`
		);
		return { game: updated, passedOut, hand: blackjackView(await this.currentHand(game.id)) };
	}
}

export const casinoService = new CasinoService();
