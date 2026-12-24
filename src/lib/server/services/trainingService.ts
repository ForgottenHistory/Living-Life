import { db } from '../db';
import { courseEnrollments, games } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type { CourseEnrollment, Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { RISE, spendTime, type TimeSpent } from '$lib/game/needs';
import { MEAL_MINUTES } from '$lib/game/meals';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import { skillLabel, type SkillId } from '$lib/game/skills';
import {
	GROCERY_PRICE,
	GROCERY_SHOP_MINUTES,
	GYM_DAY_FEE,
	GYM_LOCATION_ID,
	GYM_MEMBERSHIP_DAYS,
	GYM_MEMBERSHIP_PRICE,
	MARKET_LOCATION_ID,
	PIECE_MINUTES,
	SELL_MIN_LEVEL,
	COOK_XP,
	canCookHere,
	canTrainHere,
	cookMinutes,
	creativityLevel,
	getTraining,
	isGymMember,
	needsGymPass,
	pieceRange,
	trainingXp
} from '$lib/game/training';
import {
	COLLEGE_LOCATION_ID,
	courseOver,
	getCourse,
	isDuringSession,
	lastSessionDay,
	minutesLeftInSession,
	sessionXpFor,
	sessionsTotal
} from '$lib/game/courses';
import { miniGameXp } from '$lib/game/minigames';

const money = (n: number) => Math.round(n * 100) / 100;

/** What a training action gives back on top of the usual action result. */
export interface TrainingResult extends ActionResult {
	skill: SkillId;
	xp: number;
	levelUp: number | null;
}

/**
 * Getting better at things (skills.ts): training at the gym, in the park and
 * at home, cooking at home with groceries from the market, selling what you
 * make, and night classes at the college. Every clock-moving action here
 * goes through spendTime and rolls (or clears) the encounter like waiting.
 */
class TrainingService {
	private async game(gameId: number, userId: number): Promise<Game | null> {
		return gameService.getGameById(gameId, userId);
	}

	/**
	 * The shared end of a clock-moving action: write `set` with the time spent,
	 * roll an encounter where you are (or clear it if you passed out), and the
	 * usual background work. Returns the caught-up game.
	 */
	private async finish(game: Game, userId: number, spent: TimeSpent, set: Partial<Game>): Promise<ActionResult> {
		const [updated] = await db
			.update(games)
			.set({
				...set,
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	private assertOpenHere(game: Game): void {
		const here = getLocation(game.locationId);
		if (!isOpenAt(here, game.hour)) throw new GameActionError(`${here.name} is closed`, 409);
	}

	/**
	 * A training session (training.ts) for `minutes`, one of its durations.
	 * Exercise works your needs harder (`extraFatigue`, `extraHunger`). The gym
	 * charges a day fee unless you're a member. Experience is granted even if
	 * it exhausts you (judged at the end, like a shift). Creativity practice at
	 * SELL_MIN_LEVEL or above works toward finished pieces you can sell.
	 * `miniGame` is the session's mini game score (0-1, null when skipped): a
	 * good one adds experience (`miniGameXp`).
	 */
	async train(gameId: number, userId: number, trainingId: string, minutes: number, miniGame: number | null = null): Promise<(TrainingResult & { fee: number; piecesFinished: number }) | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const training = getTraining(trainingId);
		if (!training) throw new GameActionError('No such training', 400);
		if (!canTrainHere(training, game)) throw new GameActionError(`You can't do that here`, 400);
		if (!training.durations.includes(minutes)) throw new GameActionError('Pick one of the offered durations', 400);
		this.assertOpenHere(game);

		const fee = needsGymPass(training) && !isGymMember(game, game.day) ? GYM_DAY_FEE : 0;
		if (game.money < fee) throw new GameActionError(`The day pass is ${formatMoney(fee)}`, 409);

		// Working harder: the extra rise is added up front, and spendTime judges passing out at the end
		const spent = spendTime(
			{
				...game,
				fatigue: game.fatigue + RISE.fatigue * minutes * training.extraFatigue,
				hunger: game.hunger + RISE.hunger * minutes * training.extraHunger
			},
			minutes
		);
		const xp = miniGameXp(trainingXp(training, minutes, game.homeId), miniGame);
		const gained = await lifeService.gainSkill(game, training.skill, xp);

		let piecesFinished = 0;
		const art: Partial<Game> = {};
		if (training.skill === 'creativity' && creativityLevel(game.skills) >= SELL_MIN_LEVEL) {
			const progress = game.artProgress + minutes;
			piecesFinished = Math.floor(progress / PIECE_MINUTES);
			art.artProgress = progress % PIECE_MINUTES;
			art.artPieces = game.artPieces + piecesFinished;
			if (piecesFinished > 0) {
				await lifeService.log(
					game,
					'skill',
					piecesFinished === 1 ? 'Finished a piece worth selling.' : `Finished ${piecesFinished} pieces worth selling.`,
					'good'
				);
			}
		}

		const result = await this.finish(game, userId, spent, {
			money: money(game.money - fee),
			skills: gained.skills,
			...art
		});
		return { ...result, skill: training.skill, xp, levelUp: gained.levelUp, fee, piecesFinished };
	}

	/** A gym membership: GYM_MEMBERSHIP_DAYS more, from today or from when it runs out. No time. */
	async buyMembership(gameId: number, userId: number) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		if (game.locationId !== GYM_LOCATION_ID) throw new GameActionError('Memberships are sold at the gym', 400);
		if (game.money < GYM_MEMBERSHIP_PRICE) {
			throw new GameActionError(`A membership is ${formatMoney(GYM_MEMBERSHIP_PRICE)}`, 409);
		}
		const from = Math.max(game.day, game.gymMemberUntilDay ?? 0);
		const [updated] = await db
			.update(games)
			.set({
				money: money(game.money - GYM_MEMBERSHIP_PRICE),
				gymMemberUntilDay: from + GYM_MEMBERSHIP_DAYS,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'skill', `Bought a gym membership for ${formatMoney(GYM_MEMBERSHIP_PRICE)}.`, 'neutral');
		return { game: updated };
	}

	/** Groceries at the market: `count` meals' worth, GROCERY_SHOP_MINUTES. */
	async buyGroceries(gameId: number, userId: number, count: number): Promise<ActionResult | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		if (!Number.isInteger(count) || count < 1) throw new GameActionError('Buy at least one meal of groceries', 400);
		if (game.locationId !== MARKET_LOCATION_ID) {
			throw new GameActionError(`Groceries are sold at ${getLocation(MARKET_LOCATION_ID).name}`, 400);
		}
		this.assertOpenHere(game);
		const cost = money(GROCERY_PRICE * count);
		if (game.money < cost) throw new GameActionError(`That's ${formatMoney(cost)}`, 409);
		const spent = spendTime(game, GROCERY_SHOP_MINUTES);
		return this.finish(game, userId, spent, { money: money(game.money - cost), groceries: game.groceries + count });
	}

	/**
	 * Cook at home (a kitchen) from one meal of groceries, then eat it: the
	 * cooking (shorter the better you cook) awake, then MEAL_MINUTES eating.
	 * If cooking exhausts you, you pass out before eating and keep the groceries.
	 */
	async cook(gameId: number, userId: number): Promise<TrainingResult | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		if (!canCookHere(game)) throw new GameActionError('You need to be home, with a kitchen', 400);
		if (game.groceries < 1) throw new GameActionError('No groceries: buy some at the market', 409);

		const prep = spendTime(game, cookMinutes(game.skills));
		if (prep.passedOut !== null) {
			const result = await this.finish(game, userId, prep, {});
			return { ...result, skill: 'cooking', xp: 0, levelUp: null };
		}
		const meal = spendTime({ ...game, ...prep.set }, MEAL_MINUTES, 'eating');
		const gained = await lifeService.gainSkill(game, 'cooking', COOK_XP);
		const result = await this.finish(game, userId, meal, { groceries: game.groceries - 1, skills: gained.skills });
		return { ...result, skill: 'cooking', xp: COOK_XP, levelUp: gained.levelUp };
	}

	/** Sell a finished piece online, from anywhere: a random price for your level. No time. */
	async sellPiece(gameId: number, userId: number) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		if (game.artPieces < 1) throw new GameActionError('You have nothing finished to sell', 409);
		const level = creativityLevel(game.skills);
		if (level < SELL_MIN_LEVEL) throw new GameActionError(`Nobody buys work below creativity level ${SELL_MIN_LEVEL}`, 409);
		const range = pieceRange(level);
		const price = range.min + Math.floor(Math.random() * (range.max - range.min + 1));
		const [updated] = await db
			.update(games)
			.set({ money: money(game.money + price), artPieces: game.artPieces - 1, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'skill', `Sold a piece of your work for ${formatMoney(price)}.`, 'good');
		return { game: updated, price };
	}

	// ── Night classes ──

	async enrollments(gameId: number): Promise<CourseEnrollment[]> {
		return db.select().from(courseEnrollments).where(eq(courseEnrollments.gameId, gameId));
	}

	/** Enrol at the college (open, you're there): the fee up front. No time. Once per course. */
	async enroll(gameId: number, userId: number, courseId: string) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const course = getCourse(courseId);
		if (!course) throw new GameActionError('No such course', 400);
		const college = getLocation(COLLEGE_LOCATION_ID);
		if (game.locationId !== COLLEGE_LOCATION_ID) throw new GameActionError(`Enrol at ${college.name}`, 400);
		this.assertOpenHere(game);
		const existing = (await this.enrollments(gameId)).find((e) => e.courseId === course.id);
		if (existing?.status === 'active') throw new GameActionError("You're already enrolled", 409);
		if (existing) throw new GameActionError("You've already taken that course", 409);
		if (game.money < course.price) throw new GameActionError(`The fee is ${formatMoney(course.price)}`, 409);

		await db.insert(courseEnrollments).values({
			gameId,
			courseId: course.id,
			enrolledDay: game.day,
			endDay: lastSessionDay(course, game.day, game.hour),
			sessionsTotal: sessionsTotal(course)
		});
		const [updated] = await db
			.update(games)
			.set({ money: money(game.money - course.price), updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'skill', `Enrolled in ${course.name} for ${formatMoney(course.price)}.`, 'neutral');
		return { game: updated };
	}

	/**
	 * Attend a session of a course you're enrolled in: at the college, during
	 * the session, once a day. Runs to the session's end; experience by the
	 * minute, plus the mini game's bonus (`miniGame`, as for `train`).
	 */
	async attend(gameId: number, userId: number, courseId: string, miniGame: number | null = null): Promise<(TrainingResult & { minutes: number }) | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const course = getCourse(courseId);
		if (!course) throw new GameActionError('No such course', 400);
		if (game.locationId !== COLLEGE_LOCATION_ID) throw new GameActionError('Classes are at the college', 400);
		const enrollment = (await this.enrollments(gameId)).find((e) => e.courseId === course.id && e.status === 'active');
		if (!enrollment) throw new GameActionError("You're not enrolled in that", 409);
		if (!isDuringSession(course, game.day, game.hour) || game.day > enrollment.endDay) {
			throw new GameActionError("There's no session on right now", 409);
		}
		if (enrollment.lastAttendedDay === game.day) throw new GameActionError('You already went today', 409);
		const minutes = minutesLeftInSession(course, game.hour, game.minute);

		const spent = spendTime(game, minutes);
		const xp = miniGameXp(sessionXpFor(course, minutes), miniGame);
		const gained = await lifeService.gainSkill(game, course.skill, xp);
		await db
			.update(courseEnrollments)
			.set({ sessionsAttended: enrollment.sessionsAttended + 1, lastAttendedDay: game.day })
			.where(eq(courseEnrollments.id, enrollment.id));
		const result = await this.finish(game, userId, spent, { skills: gained.skills });
		return { ...result, skill: course.skill, xp, levelUp: gained.levelUp, minutes };
	}
}

export const trainingService = new TrainingService();

/**
 * Courses whose last session is over: settled with a bonus for the share of
 * sessions you attended, and a feed line. Idempotent: settled rows are
 * marked 'completed'.
 */
registerCatchUp('courses', async (game) => {
	const active = await db
		.select()
		.from(courseEnrollments)
		.where(and(eq(courseEnrollments.gameId, game.id), eq(courseEnrollments.status, 'active')));
	let skills = game.skills;
	for (const enrollment of active) {
		const course = getCourse(enrollment.courseId);
		if (course && !courseOver(course, enrollment.endDay, game.day, game.hour)) continue;
		await db.update(courseEnrollments).set({ status: 'completed' }).where(eq(courseEnrollments.id, enrollment.id));
		if (!course) continue;
		const { sessionsAttended: went, sessionsTotal: total } = enrollment;
		if (went === 0) {
			await lifeService.log(game, 'skill', `${course.name} is over. You never went; the fee's gone.`, 'bad');
			continue;
		}
		const bonus = Math.round((course.completionXp * went) / total);
		const gained = await lifeService.gainSkill({ ...game, skills }, course.skill, bonus);
		skills = gained.skills;
		await lifeService.log(
			game,
			'skill',
			`Finished ${course.name}: ${went} of ${total} sessions. +${bonus} ${skillLabel(course.skill).toLowerCase()} experience.`,
			'good'
		);
	}
	if (skills !== game.skills) return { skills };
});
