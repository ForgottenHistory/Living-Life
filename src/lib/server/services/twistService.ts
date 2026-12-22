import { randomInt } from 'node:crypto';
import { db } from '../db';
import { characters, contacts, games, twistState, twists } from '../db/schema';
import { and, asc, eq, lte } from 'drizzle-orm';
import type { Game, Twist } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { peopleService } from './peopleService';
import { personaService } from './personaService';
import { reputationService } from './reputationService';
import { addMinutes, MINUTES_PER_HOUR } from '$lib/game/clock';
import { absoluteMinutes } from '$lib/game/people';
import { formatMoney } from '$lib/game/money';
import { NEED_MAX, spendTime } from '$lib/game/needs';
import { addHeat } from '$lib/game/underworld';
import { skillLabel } from '$lib/game/skills';
import {
	FIRST_TWIST_DAYS,
	TWISTS,
	TWIST_GAP_DAYS,
	TWIST_SKILL_XP,
	choiceOdds,
	daysToMinutes,
	fillTwist,
	getTwist,
	stepFits,
	type TwistEffects,
	type TwistOutcome,
	type TwistStory
} from '$lib/game/twists';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;
const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

/** The open twist, as the city page shows it. */
export interface TwistView {
	id: number;
	/** Changes with every step, so the page knows it's a new one. */
	key: string;
	title: string;
	text: string;
	who: { name: string; image: string | null } | null;
	/** When it's decided without you. */
	answerBy: { day: number; hour: number; minute: number };
	choices: {
		id: string;
		label: string;
		cost: number;
		minutes: number;
		/** The chance it works, 0-1; null when nothing can go wrong. */
		odds: number | null;
		skill: string | null;
	}[];
}

/**
 * Plot twists ($lib/game/twists.ts): the catch-up starts a story now and then,
 * brings its follow-ups when they're due and you're somewhere they fit, and
 * settles the ones you left too long; `answer` is you picking what to do. One
 * is open at a time, and none come up while you're talking to someone.
 */
class TwistService {
	// ── City page ──

	/** The twist waiting on you, or null (also while you're with someone: it keeps). */
	async view(game: Game): Promise<TwistView | null> {
		if (game.encounterConversationId !== null) return null;
		const [row] = await db
			.select({ twist: twists, name: characters.name, image: characters.thumbnailData })
			.from(twists)
			.leftJoin(characters, eq(characters.id, twists.characterId))
			.where(and(eq(twists.gameId, game.id), eq(twists.state, 'open')))
			.limit(1);
		const step = row && getTwist(row.twist.storyId)?.steps[row.twist.step];
		if (!step) return null;
		const values = { who: row.name ?? undefined, amount: formatMoney(row.twist.amount) };
		return {
			id: row.twist.id,
			key: `${row.twist.id}:${row.twist.step}`,
			title: fillTwist(step.title, values),
			text: fillTwist(step.text, values),
			who: row.name ? { name: row.name, image: row.image } : null,
			answerBy: addMinutes(1, 0, 0, row.twist.answerBy ?? 0),
			choices: step.choices.map((c) => ({
				id: c.id,
				label: c.label,
				cost: c.cost ?? 0,
				minutes: c.minutes ?? 0,
				odds: c.odds ? choiceOdds(c, game.skills) : null,
				skill: c.odds?.skill ? skillLabel(c.odds.skill) : null
			}))
		};
	}

	// ── What you do ──

	/**
	 * Your choice on the open twist: its cost and time, the throw if it can go
	 * wrong, then what comes of it. One that takes time ends like any
	 * clock-moving action, without a new encounter: you were busy.
	 */
	async answer(
		gameId: number,
		userId: number,
		twistId: number,
		choiceId: string
	): Promise<(ActionResult & { outcome: string; tone: 'good' | 'bad' | 'neutral' }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (game.encounterConversationId !== null) throw new GameActionError("You're with someone: finish talking first", 409);
		const [twist] = await db
			.select()
			.from(twists)
			.where(and(eq(twists.id, twistId), eq(twists.gameId, game.id), eq(twists.state, 'open')))
			.limit(1);
		const choice = twist && getTwist(twist.storyId)?.steps[twist.step]?.choices.find((c) => c.id === choiceId);
		if (!choice) throw new GameActionError('That moment has passed', 409);
		const cost = choice.cost ?? 0;
		if (game.money < cost) throw new GameActionError(`You need ${formatMoney(cost)}`, 409);
		// Two clicks at once: only the first counts
		if (!(await this.close(twist))) throw new GameActionError('That moment has passed', 409);

		const works = !choice.odds || chance() < choiceOdds(choice, game.skills);
		const outcome = works ? choice.outcome : (choice.fail ?? choice.outcome);
		const spent = choice.minutes ? spendTime(game, choice.minutes) : null;
		const after: Game = { ...game, ...spent?.set, money: cents(game.money - cost) };
		const { set, text } = await this.apply(after, userId, twist, outcome);
		const skills = choice.odds?.skill ? { skills: (await lifeService.gainSkill(after, choice.odds.skill, TWIST_SKILL_XP)).skills } : {};

		const [updated] = await db
			.update(games)
			.set({ ...(spent ? { ...NO_ENCOUNTER, ...spent.set } : {}), money: after.money, ...set, ...skills, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		if (spent) {
			memoryService.summariseEnded(game.id, userId);
			textService.missedMeetups(game.id, userId);
			gameService.maybeTextFirst(updated, userId, spent.passedOut);
		}
		return {
			game: await lifeService.catchUp(updated, userId),
			passedOut: spent?.passedOut ?? null,
			outcome: text,
			tone: outcome.tone ?? 'neutral'
		};
	}

	/** Take an open step off the table; false if something else already has. */
	private async close(twist: Twist): Promise<boolean> {
		const closed = await db
			.update(twists)
			.set({ state: 'closed' })
			.where(and(eq(twists.id, twist.id), eq(twists.state, 'open'), eq(twists.step, twist.step)))
			.returning({ id: twists.id });
		return closed.length > 0;
	}

	/**
	 * What comes of a closed step, at `game`'s time: the effects (columns to
	 * set returned, reputation and closeness written), a feed line, what people
	 * hear, a text from who it's about, and the follow-up if there is one.
	 */
	private async apply(game: Game, userId: number, twist: Twist, outcome: TwistOutcome): Promise<{ set: Partial<Game>; text: string }> {
		const { set, amount } = this.effects(game, outcome.effects);
		const who = await this.nameOf(twist.characterId);
		const values = { who, amount: formatMoney(amount) };
		const text = fillTwist(outcome.text, values);
		await lifeService.log(game, 'twist', text, outcome.tone ?? 'neutral');

		const { standing, notoriety, points } = outcome.effects ?? {};
		if (standing) await reputationService.bump(game, 'standing', standing, `twist: ${twist.storyId}`);
		if (notoriety) await reputationService.bump(game, 'notoriety', notoriety, `twist: ${twist.storyId}`);
		if (points && twist.characterId !== null) await peopleService.addPoints(game.id, twist.characterId, points);

		const next = outcome.next && (outcome.next.chance === undefined || chance() < outcome.next.chance) ? outcome.next : null;
		const row: Partial<Twist> = {};
		if (next) Object.assign(row, { state: 'waiting', step: next.step, dueAt: absoluteMinutes(game) + daysToMinutes(next.days, chance()) });
		if (outcome.talk) Object.assign(row, { talk: fillTwist(outcome.talk, values), talkDay: game.day });
		if (Object.keys(row).length > 0) await db.update(twists).set(row).where(eq(twists.id, twist.id));

		if (outcome.tell && twist.characterId !== null) this.tell(game, userId, twist.characterId, fillTwist(outcome.tell, values));
		return { set, text };
	}

	/** The columns an outcome's effects set, and the money that changed hands. */
	private effects(game: Game, effects: TwistEffects = {}): { set: Partial<Game>; amount: number } {
		const set: Partial<Game> = {};
		const change = (effects.money ?? 0) - Math.round(game.money * (effects.loseCashShare ?? 0));
		if (change) set.money = cents(Math.max(0, game.money + change));
		if (effects.heat) set.heat = addHeat(game.heat, effects.heat);
		if (effects.performance && game.jobId) set.jobPerformance = clamp(game.jobPerformance + effects.performance, 100);
		if (effects.hunger) set.hunger = clamp(game.hunger + effects.hunger, NEED_MAX);
		if (effects.fatigue) set.fatigue = clamp(game.fatigue + effects.fatigue, NEED_MAX);
		if (effects.followers) set.followers = Math.max(0, game.followers + effects.followers);
		return { set, amount: Math.abs(cents((set.money ?? game.money) - game.money)) };
	}

	private async nameOf(characterId: number | null): Promise<string | undefined> {
		if (characterId === null) return undefined;
		const [row] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		return row?.name;
	}

	/** They text you about it, in the background; without a text, the feed line has said it. */
	private tell(game: Game, userId: number, characterId: number, what: string): void {
		(async () => {
			const user = (await personaService.getActiveUserInfo(userId)).name;
			await textService.textAbout(game, userId, characterId, 'text_twist', { what_happened: fillTwist(what, { user }) });
		})().catch((error) => console.error('Failed to text about a plot twist:', error));
	}

	// ── Catch-up ──

	/** Settle what you left too long, then bring the next step that's due, or a new story. */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		if (game.encounterConversationId !== null) return;
		const now = absoluteMinutes(game);

		const [open] = await db
			.select()
			.from(twists)
			.where(and(eq(twists.gameId, game.id), eq(twists.state, 'open')))
			.limit(1);
		if (open) {
			const step = getTwist(open.storyId)?.steps[open.step];
			if (step && now < (open.answerBy ?? 0)) return;
			// A step that's no longer in the game just goes away
			if (!(await this.close(open)) || !step) return;
			return (await this.apply(game, userId, open, step.timeout)).set;
		}

		const waiting = await db
			.select()
			.from(twists)
			.where(and(eq(twists.gameId, game.id), eq(twists.state, 'waiting'), lte(twists.dueAt, now)))
			.orderBy(asc(twists.dueAt));
		for (const twist of waiting) {
			const step = getTwist(twist.storyId)?.steps[twist.step];
			if (step && stepFits(step, game)) return this.open(game, twist);
		}
		return this.start(game, now);
	}

	/** Put a waiting step in front of you, with what has already happened. */
	private async open(game: Game, twist: Twist): Promise<Partial<Game> | void> {
		const step = getTwist(twist.storyId)!.steps[twist.step];
		const { set, amount } = this.effects(game, step.effects);
		const opened = await db
			.update(twists)
			.set({ state: 'open', answerBy: absoluteMinutes(game) + step.hours * MINUTES_PER_HOUR, amount })
			.where(and(eq(twists.id, twist.id), eq(twists.state, 'waiting')))
			.returning({ id: twists.id });
		if (opened.length > 0) return set;
	}

	/**
	 * A new story, once it's time and you're somewhere it can start. Ones you
	 * haven't had come first, even if that means waiting until you go out;
	 * after that, the one longest ago comes round again.
	 */
	private async start(game: Game, now: number): Promise<Partial<Game> | void> {
		const [state] = await db.select().from(twistState).where(eq(twistState.gameId, game.id)).limit(1);
		if (!state) {
			await db
				.insert(twistState)
				.values({ gameId: game.id, nextAt: now + daysToMinutes(FIRST_TWIST_DAYS, chance()) })
				.onConflictDoNothing();
			return;
		}
		if (now < state.nextAt) return;

		const had = await db.select().from(twists).where(eq(twists.gameId, game.id)).orderBy(asc(twists.id));
		const people = (await db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id)))
			.map((c) => c.id)
			// Someone who's right here can't also be on the phone or across the street
			.filter((id) => id !== game.encounterCharacterId);
		const suits = TWISTS.filter(
			(t) =>
				!had.some((h) => h.storyId === t.id && h.state !== 'closed') &&
				(!t.who || people.length > 0) &&
				(!t.when || t.when(game))
		);
		const lastHad = (t: TwistStory) => had.findLastIndex((h) => h.storyId === t.id);
		const fresh = suits.filter((t) => lastHad(t) === -1);
		const next = fresh.length > 0 ? fresh : suits.sort((a, b) => lastHad(a) - lastHad(b)).slice(0, 1);
		const fits = next.filter((t) => stepFits(t.steps[t.first], game));
		if (fits.length === 0) return;
		const story = fits[randomInt(fits.length)];

		// Moved first, compare-and-set, so two catch-ups at once can't both start one
		const moved = await db
			.update(twistState)
			.set({ nextAt: now + daysToMinutes(TWIST_GAP_DAYS, chance()) })
			.where(and(eq(twistState.gameId, game.id), eq(twistState.nextAt, state.nextAt)))
			.returning({ gameId: twistState.gameId });
		if (moved.length === 0) return;
		const [twist] = await db
			.insert(twists)
			.values({
				gameId: game.id,
				storyId: story.id,
				step: story.first,
				state: 'waiting',
				characterId: story.who ? people[randomInt(people.length)] : null,
				dueAt: now
			})
			.returning();
		return this.open(game, twist);
	}
}

export const twistService = new TwistService();

registerCatchUp('twists', (game, userId) => twistService.catchUp(game, userId));
