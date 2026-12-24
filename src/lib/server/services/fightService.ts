import { randomInt } from 'node:crypto';
import { db } from '../db';
import { fighters, fights, games } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type { FightRow, FighterRow, Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { reputationService } from './reputationService';
import { NEED_MAX, RISE, STARVING_AT, spendTime } from '$lib/game/needs';
import { absMinutes } from '$lib/game/jobs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import {
	BRUISES_CLEARED,
	BRUISES_MAX,
	FIGHTS_LABEL,
	FIGHT_CLUB_ID,
	FIGHT_EXTRA_FATIGUE,
	FIGHT_EXTRA_HUNGER,
	FIGHT_MINUTES,
	FIGHT_WIN_XP,
	FIGHT_XP,
	LADDER,
	RUNG_NOTORIETY,
	TITLE_NOTORIETY,
	betOptions,
	bookChance,
	bookOdds,
	bruisesFrom,
	bruisesNow,
	buildOf,
	exchange,
	fightsOn,
	getFighter,
	isChampion,
	minutesToCleared,
	nextOpponent,
	rankLabel,
	readChance,
	roundOf,
	startFight,
	type Fighter,
	type FightState,
	type Move
} from '$lib/game/fightclub';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const rng = () => randomInt(0, 1_000_000) / 1_000_000;
const now = (game: Pick<Game, 'day' | 'hour' | 'minute'>) => absMinutes(game.day, game.hour, game.minute);

/** What a settled fight came to. */
export interface FightOutcome {
	won: boolean;
	title: string;
	text: string;
	/** Money in or out over the whole fight: the purse and the bet. */
	delta: number;
	xp: number;
	levelUp: number | null;
	bruises: number;
}

/** The fight as you see it: everything but their next move. */
function fightView(row: FightRow) {
	const state = JSON.parse(row.state) as FightState;
	const fighter = getFighter(row.fighterId) ?? LADDER[0];
	return {
		fighter: { name: fighter.name, blurb: fighter.blurb },
		purse: row.purse,
		bet: row.bet,
		odds: row.odds,
		round: roundOf(row.exchanges),
		exchanges: row.exchanges,
		you: { health: state.you.health, maxHealth: state.you.maxHealth, wind: state.you.wind, maxWind: state.you.maxWind },
		them: { health: state.them.health, maxHealth: state.them.maxHealth, wind: state.them.wind, maxWind: state.them.maxWind },
		log: state.log,
		tell: state.tell,
		read: readChance(state.you.build, state.them.build),
		result: state.result
	};
}
export type FightView = ReturnType<typeof fightView>;

/**
 * The fight club ($lib/game/fightclub.ts): the ladder, a fight one exchange at
 * a time (kept on the server), the purse and the bet on yourself, bruises. The
 * fight's time is spent when it ends, through spendTime like everything else.
 */
class FightService {
	private async fighter(gameId: number): Promise<FighterRow | null> {
		const [row] = await db.select().from(fighters).where(eq(fighters.gameId, gameId)).limit(1);
		return row ?? null;
	}

	/** The unfinished fight, if there is one. */
	async current(gameId: number): Promise<FightRow | null> {
		const [row] = await db
			.select()
			.from(fights)
			.where(and(eq(fights.gameId, gameId), eq(fights.finished, false)))
			.limit(1);
		return row ?? null;
	}

	/** You on the ladder, who's next and what the book says, and the fight you're in. */
	async view(game: Game) {
		const me = await this.fighter(game.id);
		const open = await this.current(game.id);
		const bruises = bruisesNow(me, now(game));
		const rung = me?.rung ?? 0;
		const { fighter } = nextOpponent(rung, me?.defences ?? 0);
		const build = buildOf(game.skills);
		return {
			/** Whether you've ever fought here. */
			known: me !== null,
			rung,
			rank: rankLabel(rung),
			champion: isChampion(rung),
			wins: me?.wins ?? 0,
			losses: me?.losses ?? 0,
			defences: me?.defences ?? 0,
			bruises,
			clearedIn: minutesToCleared(bruises),
			build,
			next: {
				id: fighter.id,
				name: fighter.name,
				blurb: fighter.blurb,
				build: fighter.build,
				purse: fighter.purse,
				odds: bookOdds(bookChance(build, fighter.build, 1 - bruises / BRUISES_MAX)),
				bets: betOptions(fighter.purse)
			},
			fight: open ? fightView(open) : null
		};
	}

	/** Step into the ring with whoever's next, with `bet` on yourself (0 = none). */
	async start(gameId: number, userId: number, bet: number): Promise<{ game: Game; fight: FightView } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const club = getLocation(FIGHT_CLUB_ID);
		if (game.locationId !== FIGHT_CLUB_ID) throw new GameActionError(`Fights are at ${club.name}`, 400);
		if (!isOpenAt(club, game.hour) || !fightsOn(game.hour)) throw new GameActionError(`Fights are on ${FIGHTS_LABEL}`, 409);
		if (game.encounterConversationId !== null) throw new GameActionError("You're with someone: finish talking first", 409);
		if (await this.current(gameId)) throw new GameActionError("You're already in a fight", 409);
		if (game.hunger >= STARVING_AT) throw new GameActionError("You're too hungry to stand up straight: eat first", 409);

		const me = await this.fighter(gameId);
		const bruises = bruisesNow(me, now(game));
		if (bruises > BRUISES_CLEARED) throw new GameActionError("The doorman takes one look at you and shakes his head. Heal up first.", 409);
		const defences = me?.defences ?? 0;
		const { fighter, index } = nextOpponent(me?.rung ?? 0, defences);
		if (bet !== 0 && !betOptions(fighter.purse).includes(bet)) throw new GameActionError('The book only takes the bets on the board', 400);
		if (game.money < bet) throw new GameActionError(`You don't have ${formatMoney(bet)} to put down`, 409);

		const build = buildOf(game.skills);
		const condition = 1 - bruises / BRUISES_MAX;
		const state = startFight(build, fighter, condition, 1 - game.fatigue / (NEED_MAX * 2), rng);
		// The last fight's row makes way for this one
		await db.delete(fights).where(and(eq(fights.gameId, gameId), eq(fights.finished, true)));
		const [row] = await db
			.insert(fights)
			.values({
				gameId,
				fighterId: fighter.id,
				ladderIndex: index,
				defences,
				purse: fighter.purse,
				bet,
				odds: bookOdds(bookChance(build, fighter.build, condition)),
				startedAt: now(game),
				startHealth: state.you.health,
				state: JSON.stringify(state)
			})
			.onConflictDoNothing()
			.returning();
		if (!row) throw new GameActionError("You're already in a fight", 409);
		let updated = game;
		if (bet > 0) {
			[updated] = await db
				.update(games)
				.set({ money: cents(game.money - bet), updatedAt: new Date() })
				.where(eq(games.id, gameId))
				.returning();
		}
		return { game: updated, fight: fightView(row) };
	}

	/** The fighter in `row`, as good as they were when it started (a challenger is better each time). */
	private opponent(row: FightRow): Fighter {
		const fighter = getFighter(row.fighterId);
		if (!fighter) throw new GameActionError('No such fighter', 409);
		return fighter;
	}

	/** One exchange: your move against theirs. The last one settles the fight. */
	async move(gameId: number, userId: number, move: Move) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const row = await this.current(gameId);
		if (!row) throw new GameActionError("You're not in a fight", 409);
		return this.advance(game, userId, row, exchange(JSON.parse(row.state), move, this.opponent(row), rng));
	}

	/** Throw in the towel: a loss, but you keep the teeth you have. */
	async quit(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const row = await this.current(gameId);
		if (!row) throw new GameActionError("You're not in a fight", 409);
		const state = JSON.parse(row.state) as FightState;
		return this.advance(game, userId, row, { ...state, result: { won: false, by: 'towel' } });
	}

	/** Store the fight's new state (once: a second click on the same exchange is refused) and settle it if it's over. */
	private async advance(game: Game, userId: number, row: FightRow, state: FightState) {
		const [stored] = await db
			.update(fights)
			.set({ state: JSON.stringify(state), exchanges: state.log.length, finished: state.result !== null })
			.where(and(eq(fights.gameId, game.id), eq(fights.exchanges, row.exchanges), eq(fights.finished, false)))
			.returning();
		if (!stored) throw new GameActionError('That exchange is already over', 409);
		if (!state.result) return { game, fight: fightView(stored), outcome: null, passedOut: null };

		const settled = await this.settle(game, stored, state);
		const spent = spendTime(
			{
				...game,
				fatigue: game.fatigue + RISE.fatigue * FIGHT_MINUTES * FIGHT_EXTRA_FATIGUE,
				hunger: game.hunger + RISE.hunger * FIGHT_MINUTES * FIGHT_EXTRA_HUNGER
			},
			FIGHT_MINUTES
		);
		const [updated] = await db
			.update(games)
			.set({
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: NO_ENCOUNTER),
				...settled.set,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		const result: ActionResult = { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
		return { ...result, fight: fightView(stored), outcome: settled.outcome };
	}

	/**
	 * What a finished fight comes to: your place on the ladder, your record and
	 * bruises (written here), the purse and the bet, experience, and word of it.
	 * Returns the columns to set on the life.
	 */
	async settle(game: Game, row: FightRow, state: FightState): Promise<{ set: Partial<Game>; outcome: FightOutcome }> {
		const { won, by } = state.result!;
		const fighter = this.opponent(row);
		const before = await this.fighter(game.id);
		const wasChampion = isChampion(before?.rung ?? 0);
		// A win moves you past them; losing the title drops you to just below whoever took it
		const rung = won ? (wasChampion ? LADDER.length : row.ladderIndex + 1) : wasChampion ? row.ladderIndex : (before?.rung ?? 0);
		const defences = won && wasChampion ? row.defences + 1 : 0;
		const bruises = Math.min(BRUISES_MAX, bruisesNow(before, now(game)) + bruisesFrom(row.startHealth, state));
		const wonTitle = won && !wasChampion && isChampion(rung);
		const club = getLocation(FIGHT_CLUB_ID).name;

		const how = {
			knockout: won ? `You knocked out ${fighter.name}` : `${fighter.name} knocked you out`,
			decision: won ? `You went the distance with ${fighter.name} and took it` : `You went the distance with ${fighter.name} and the room gave it to them`,
			towel: `You threw in the towel against ${fighter.name}`,
			left: `You walked out on your fight with ${fighter.name}`
		}[by];
		const place = wonTitle
			? `You're the champion of ${club}.`
			: won
				? wasChampion
					? `The title stays yours: ${defences} ${defences === 1 ? 'defence' : 'defences'} in a row.`
					: `You're ${rankLabel(rung)} on the ladder.`
				: wasChampion
					? `The title is gone. You're ${rankLabel(rung)}.`
					: `You stay ${rankLabel(rung).replace('Unranked', 'unranked')}.`;

		const back = won ? cents(row.purse + row.bet * row.odds) : 0;
		const delta = cents(back - row.bet);
		const money = delta === 0 ? '' : delta > 0 ? ` +${formatMoney(delta)}.` : ` −${formatMoney(-delta)}.`;
		await lifeService.log(game, 'fight', `${how}. ${place}${money}`, won ? 'good' : 'bad');

		const talk = {
			knockout: won ? `{user} knocked out ${fighter.name} at ${club}.` : `{user} got knocked out by ${fighter.name} at ${club}.`,
			decision: `{user} went the distance with ${fighter.name} at ${club} and ${won ? 'won' : 'lost'}.`,
			towel: `{user} gave up halfway through a fight with ${fighter.name} at ${club}.`,
			left: `{user} walked out on a fight with ${fighter.name} at ${club}.`
		}[by];
		const values = {
			rung,
			defences,
			wins: (before?.wins ?? 0) + (won ? 1 : 0),
			losses: (before?.losses ?? 0) + (won ? 0 : 1),
			bruises,
			bruisesAt: now(game),
			lastDay: game.day,
			lastTalk: talk
		};
		await db.insert(fighters).values({ gameId: game.id, ...values }).onConflictDoUpdate({ target: fighters.gameId, set: values });

		if (won && !wasChampion) await reputationService.bump(game, 'notoriety', wonTitle ? TITLE_NOTORIETY : RUNG_NOTORIETY, 'fight club');
		// You learn from the punches you were there for
		const xp = state.log.length === 0 ? 0 : FIGHT_XP + (won ? FIGHT_WIN_XP : 0);
		const gained = await lifeService.gainSkill(game, 'fighting', xp);
		return {
			set: { money: cents(game.money + back), skills: gained.skills },
			outcome: {
				won,
				title: wonTitle ? 'Champion' : won ? 'You won' : 'You lost',
				text: `${how}. ${place}`,
				delta,
				xp,
				levelUp: gained.levelUp,
				bruises
			}
		};
	}
}

export type FightClubView = Awaited<ReturnType<FightService['view']>>;

export const fightService = new FightService();

/**
 * A fight left hanging: you went somewhere else, or let its time run by
 * without throwing a punch. It counts as walking out, a loss, and the bet's
 * gone. Settled once (the row is marked finished).
 */
registerCatchUp('fights', async (game) => {
	const row = await fightService.current(game.id);
	if (!row) return;
	if (game.locationId === FIGHT_CLUB_ID && now(game) - row.startedAt < FIGHT_MINUTES) return;
	const state: FightState = { ...JSON.parse(row.state), result: { won: false, by: 'left' } };
	const [stored] = await db
		.update(fights)
		.set({ state: JSON.stringify(state), finished: true })
		.where(and(eq(fights.gameId, game.id), eq(fights.finished, false)))
		.returning();
	if (!stored) return;
	return (await fightService.settle(game, stored, state)).set;
});
