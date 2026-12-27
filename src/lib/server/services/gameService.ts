import { db } from '../db';
import { games, users } from '../db/schema';
import { eq, and, desc, isNull } from 'drizzle-orm';
import type { Game } from '../db/schema';
import {
	DEFAULT_START_HOUR,
	DEFAULT_STARTING_MONEY,
	MINUTES_PER_HOUR,
	addHours,
	addMinutes,
	hourLabel,
	minutesUntilWake
} from '$lib/game/clock';
import { STARTING_NEEDS, spendTime } from '$lib/game/needs';
import { MEAL_MINUTES, getMeal } from '$lib/game/meals';
import { formatMoney } from '$lib/game/money';
import { dayWord, meetupOf, minutesUntilMeetup } from '$lib/game/meetups';
import {
	canMeetAt,
	HOME_LOCATION_ID,
	TRAVEL_HOURS,
	getLocation,
	isKnownLocation,
	isOpenAt
} from '$lib/game/city';
import { canSleepAt, getHome, isHomeId, sleepQualityAt } from '$lib/game/homes';
import { travelMinutes } from '$lib/game/transport';
import { DEFAULT_STRANGER_TEXT_SHARE, DEFAULT_TEXTS_PER_DAY, nextTextGap } from '$lib/game/textPacing';
import { absMinutes } from '$lib/game/jobs';
import { bouncerProblem } from '$lib/game/wardrobe';
import { GameActionError } from './gameActionError';
import { lifeService } from './lifeService';
import './catchUps';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { contactService } from './contactService';
import { unknownNumberService } from './unknownNumberService';
import { textService } from './textService';

// Re-exported so endpoints keep importing it from here.
export { GameActionError };

/**
 * Whether you can go from where you are to `locationId`: a known place, not
 * this one, and open when you'd arrive (judged on arrival, not departure).
 * Shared by travelling alone and going somewhere together from an encounter.
 * Someone's own place only with `invited` (assertInvited): never together.
 */
export function assertCanTravel(game: Game, locationId: string, invited = false): void {
	if (!isKnownLocation(locationId)) {
		throw new GameActionError('No such place in the city', 400);
	}
	if (locationId === game.locationId) {
		throw new GameActionError("You're already here", 400);
	}
	const arrival = addMinutes(game.day, game.hour, game.minute, travelMinutes(game));
	const destination = getLocation(locationId);
	if (isHomeId(locationId) && locationId !== game.homeId) {
		throw new GameActionError("You don't live there", 409);
	}
	if (destination.ownerCharacterId !== undefined && !invited) {
		throw new GameActionError(`You haven't been invited to ${destination.name}`, 409);
	}
	if (!isOpenAt(destination, arrival.hour)) {
		const opens = destination.hours ? ` It opens at ${hourLabel(destination.hours.open)}.` : '';
		throw new GameActionError(`${destination.name} would be closed by the time you got there.${opens}`, 409);
	}
	if (destination.roomPrice !== undefined && game.money < destination.roomPrice) {
		throw new GameActionError(`You can't afford a room at ${destination.name} (${formatMoney(destination.roomPrice)})`, 409);
	}
	const turnedAway = bouncerProblem(game, locationId);
	if (turnedAway) throw new GameActionError(turnedAway, 409);
}
export { spendTime };

/** Your money after arriving at `locationId`: a private room is paid for at the door. */
export function moneyOnArrival(game: Game, locationId: string): number {
	return Math.round((game.money - (getLocation(locationId).roomPrice ?? 0)) * 100) / 100;
}

/** The outcome of an action that moves the clock. */
export interface ActionResult {
	game: Game;
	/** Minutes spent passed out from exhaustion afterwards, or null if you didn't. */
	passedOut: number | null;
}

export interface CreateGameInput {
	cityName: string;
	startingMoney?: number;
	/** A life goal (goals.ts), or none. */
	aspiration?: string | null;
}

/**
 * Lives (save games). One is active per user at a time; the rest are paused.
 */
class GameService {
	async getActiveGame(userId: number): Promise<Game | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.userId, userId), eq(games.isActive, true)))
			.orderBy(desc(games.updatedAt))
			.limit(1);
		return game ?? null;
	}

	async getGameById(gameId: number, userId: number): Promise<Game | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		return game ?? null;
	}

	async getAllGames(userId: number): Promise<Game[]> {
		return await db
			.select()
			.from(games)
			.where(eq(games.userId, userId))
			.orderBy(desc(games.updatedAt));
	}

	async createGame(userId: number, input: CreateGameInput): Promise<Game> {
		const cityName = input.cityName.trim();
		if (!cityName) {
			throw new Error('City name is required');
		}

		const money = input.startingMoney ?? DEFAULT_STARTING_MONEY;
		if (!Number.isFinite(money) || money < 0) {
			throw new Error('Starting money must be zero or more');
		}

		return db.transaction((tx) => {
			// Starting a new life pauses any other active one, so "one active game"
			// holds without a second write path.
			tx.update(games)
				.set({ isActive: false })
				.where(and(eq(games.userId, userId), eq(games.isActive, true)))
				.run();

			const [game] = tx
				.insert(games)
				.values({
					userId,
					cityName,
					locationId: HOME_LOCATION_ID,
					isActive: true,
					day: 1,
					hour: DEFAULT_START_HOUR,
				minute: 0,
					money,
					aspiration: input.aspiration ?? null,
					...STARTING_NEEDS,
					createdAt: new Date(),
					updatedAt: new Date()
				})
				.returning()
				.all();

			return game;
		});
	}

	async setActiveGame(gameId: number, userId: number): Promise<Game | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		return db.transaction((tx) => {
			tx.update(games)
				.set({ isActive: false })
				.where(and(eq(games.userId, userId), eq(games.isActive, true)))
				.run();

			const [updated] = tx
				.update(games)
				.set({ isActive: true, updatedAt: new Date() })
				.where(eq(games.id, gameId))
				.returning()
				.all();

			return updated;
		});
	}

	/**
	 * Someone's own place can be gone to only for a meetup planned there with
	 * them, arriving while they expect you (from the hour, for
	 * MEETUP_WAIT_HOURS): true then. False for anywhere else; a 409 for their
	 * place at any other time.
	 */
	private async assertInvited(game: Game, locationId: string): Promise<boolean> {
		const place = getLocation(locationId);
		if (place.ownerCharacterId === undefined) return false;
		const contact = await contactService.get(game.id, place.ownerCharacterId);
		const meetup = contact ? meetupOf(contact) : null;
		if (!meetup || meetup.locationId !== locationId) {
			throw new GameActionError(`You haven't been invited to ${place.name}`, 409);
		}
		const arrival = addMinutes(game.day, game.hour, game.minute, travelMinutes(game));
		if (minutesUntilMeetup(meetup, arrival) > 0) {
			throw new GameActionError(
				`You'd be early: you're expected at ${place.name} ${dayWord(meetup.day, game.day)} at ${hourLabel(meetup.hour)}`,
				409
			);
		}
		return true;
	}

	/**
	 * Go somewhere else in the city. Costs travelMinutes (transport.ts), and the destination
	 * must be open when you arrive, not when you leave.
	 */
	async travel(gameId: number, userId: number, locationId: string): Promise<ActionResult | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		const invited = await this.assertInvited(game, locationId);
		assertCanTravel(game, locationId, invited);

		const spent = spendTime(game, travelMinutes(game));
		const [updated] = await db
			.update(games)
			.set({
				locationId,
				// Passed out on the way: you never got to the room
				...(spent.passedOut === null ? { money: moneyOnArrival(game, locationId) } : {}),
				// Arriving somewhere public may turn up someone (not if you passed out)
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, locationId, 'arrived', spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		this.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Let time pass where you are. */
	async wait(gameId: number, userId: number, hours: number): Promise<ActionResult | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		const spent = spendTime(game, hours * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				// Whoever was here has moved on; spending time may bring someone new.
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		this.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/**
	 * Ask someone in your phone to come and meet you here. They take
	 * TRAVEL_HOURS to arrive, which you spend waiting (needs move, and you can
	 * pass out, in which case they find nobody); then they're your encounter,
	 * 'called', and open the scene once engaged. Only in public places
	 * and private rooms, and the place must still be open when they get there.
	 * They don't get a say: you've agreed it by text, or you just ask.
	 */
	async callOver(gameId: number, userId: number, characterId: number): Promise<ActionResult | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		const here = getLocation(game.locationId);
		if (!canMeetAt(here)) {
			throw new GameActionError('You can only meet people out in the city', 400);
		}
		if (!(await contactService.get(game.id, characterId))) {
			throw new GameActionError("You don't have their number", 400);
		}
		if (game.encounterCharacterId === characterId) {
			throw new GameActionError("They're already here", 400);
		}
		const arrival = addHours(game.day, game.hour, TRAVEL_HOURS);
		if (!isOpenAt(here, arrival.hour)) {
			throw new GameActionError(`${here.name} would be closed by the time they got here`, 409);
		}

		const spent = spendTime(game, TRAVEL_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				// Whoever was here has moved on; they arrive (unless you passed out)
				...(spent.passedOut === null
					? {
							encounterCharacterId: characterId,
							encounterApproach: 'called' as const,
							encounterActivity: 'waited' as const,
							encounterConversationId: null
						}
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/**
	 * Eat a meal where you are: the place must serve it and be open, and you
	 * must afford it. Takes MEAL_MINUTES and empties hunger. Time spent in
	 * public, so it rolls for an encounter like waiting does.
	 */
	async eat(gameId: number, userId: number, mealId: string): Promise<ActionResult | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		const meal = getMeal(mealId);
		if (!meal) {
			throw new GameActionError('No such meal', 400);
		}
		const place = getLocation(meal.locationId);
		if (game.locationId !== meal.locationId) {
			throw new GameActionError(`You need to be at ${place.name} to eat that`, 400);
		}
		if (!isOpenAt(place, game.hour)) {
			throw new GameActionError(`${place.name} is closed`, 409);
		}
		if (game.money < meal.price) {
			throw new GameActionError(`You can't afford that (${formatMoney(meal.price)})`, 409);
		}

		const spent = spendTime(game, MEAL_MINUTES, 'eating');
		const [updated] = await db
			.update(games)
			.set({
				money: Math.round((game.money - meal.price) * 100) / 100,
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, game.locationId, `ate:${meal.id}`, spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		this.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Sleep until the next `wakeHour` (0-23). Only at home, or in a room with a bed. */
	async sleep(
		gameId: number,
		userId: number,
		wakeHour: number
	): Promise<{ game: Game; minutes: number } | null> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return null;

		// At home, on the park bench if you've been evicted, or in a room with a bed
		if (!canSleepAt(game.locationId, game.homeId)) {
			throw new GameActionError(
				getHome(game.homeId) ? 'You can only sleep at home' : "You've no home: the park bench is where you sleep now",
				400
			);
		}

		if (!Number.isInteger(wakeHour) || wakeHour < 0 || wakeHour > 23) {
			throw new GameActionError('Wake-up time must be a whole hour, 0-23', 400);
		}

		// You wake on the hour, so a nap from 22:40 is 9 hours 20 minutes.
		const minutes = minutesUntilWake(game.hour, game.minute, wakeHour);
		const [updated] = await db
			.update(games)
			.set({
				...spendTime(game, minutes, 'asleep', sleepQualityAt(game.locationId, game.homeId)).set,
				...NO_ENCOUNTER,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), minutes };
	}

	/**
	 * After an action where nobody turned up: is a text out of the blue due?
	 * About `users.textsPerDay` a game day (textPacing.ts), however many
	 * actions fill it; `users.strangerTextShare` percent of them from a number
	 * you don't have (`unknownNumberService`), the rest from someone in your
	 * phone (`textService.textFirst`). If no stranger can send one, someone in
	 * your phone may; never the other way round, or an empty phone would mean
	 * nothing but strangers. In the background; not if you passed out.
	 * Scammers left on read nudge on their own clock either way.
	 */
	maybeTextFirst(game: Game, userId: number, passedOut: number | null): void {
		if (passedOut !== null || game.encounterCharacterId !== null) return;
		unknownNumberService.nudgeLater(game, userId);
		this.textOutOfTheBlue(game, userId).catch((error) => console.error('📨 Text out of the blue failed:', error));
	}

	private async textOutOfTheBlue(game: Game, userId: number): Promise<void> {
		const [user] = await db
			.select({ perDay: users.textsPerDay, strangerShare: users.strangerTextShare })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		const perDay = user?.perDay ?? DEFAULT_TEXTS_PER_DAY;
		const now = absMinutes(game.day, game.hour, game.minute);
		const gap = nextTextGap(perDay);
		if (gap === null) return;
		// The first look only starts the clock, as a new life shouldn't open on a text
		const due = game.nextTextAt;
		if (due !== null && now < due) return;
		// Claimed compare-and-set, so two actions in a row can't both send one
		const [claimed] = await db
			.update(games)
			.set({ nextTextAt: now + gap })
			.where(and(eq(games.id, game.id), due === null ? isNull(games.nextTextAt) : eq(games.nextTextAt, due)))
			.returning({ id: games.id });
		if (!claimed || due === null) return;

		const strangerFirst = Math.random() * 100 < (user?.strangerShare ?? DEFAULT_STRANGER_TEXT_SHARE);
		if (strangerFirst && (await unknownNumberService.textNow(game, userId))) return;
		await textService.textFirst(game, userId);
	}

	async deleteGame(gameId: number, userId: number): Promise<boolean> {
		const game = await this.getGameById(gameId, userId);
		if (!game) return false;
		await db.delete(games).where(eq(games.id, gameId));
		return true;
	}
}

export const gameService = new GameService();
