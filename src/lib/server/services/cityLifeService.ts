import { db } from '../db';
import { games, lifeEvents, weeklyRecaps } from '../db/schema';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { Game, WeeklyRecap } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { personaService } from './personaService';
import { reputationService } from './reputationService';
import { PERFORM_STANDING } from '$lib/game/underworld';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { readPrompt } from '../prompts';
import { DAYS_PER_WEEK, MINUTES_PER_HOUR, timeLabel, weekdayLabel } from '$lib/game/clock';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import { sleepPlaceId } from '$lib/game/homes';
import { skillLevel } from '$lib/game/skills';
import { headlineFor, headlineText } from '$lib/game/news';
import {
	BUY_VEHICLE_HOURS,
	STRIKE_EXTRA_MINUTES,
	VEHICLE_COST_PERIOD_DAYS,
	VEHICLE_SHOP_ID,
	getVehicle,
	tradeInValue
} from '$lib/game/transport';
import { CLOTHING_STORE_ID, SHOPPING_HOURS, getOutfit, parseWardrobe } from '$lib/game/wardrobe';
import {
	QUIZ_PRIZE,
	QUIZ_WIN_BASE,
	QUIZ_WIN_PER_LEVEL,
	TIPS_BASE,
	TIPS_PER_LEVEL,
	getEvent,
	occurrenceDay,
	takenPart,
	withTakenPart
} from '$lib/game/events';

/** The hour the day's paper comes out: its headline is stamped then. */
export const NEWS_HOUR = 6;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Week of the life, 1-based (week 1 = days 1-7). */
export const weekOf = (day: number) => Math.floor((day - 1) / DAYS_PER_WEEK) + 1;

/**
 * City life: the shops (wheels, clothes), taking part in the week's events,
 * and the catch-ups for the daily news, a car's running costs and the weekly
 * recap.
 */
class CityLifeService {
	/**
	 * Buy a vehicle at the dealer (open, you're there). The one you have is
	 * traded in (TRADE_IN_SHARE of its price) against it. Takes
	 * BUY_VEHICLE_HOURS; a car's running costs start a week from today.
	 */
	async buyVehicle(gameId: number, userId: number, vehicleId: string): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const vehicle = getVehicle(vehicleId);
		if (!vehicle) throw new GameActionError('No such vehicle', 400);
		const shop = getLocation(VEHICLE_SHOP_ID);
		if (game.locationId !== VEHICLE_SHOP_ID) throw new GameActionError(`Vehicles are sold at ${shop.name}`, 400);
		if (!isOpenAt(shop, game.hour)) throw new GameActionError(`${shop.name} is closed`, 409);
		if (game.vehicleId === vehicle.id) throw new GameActionError('You already have one', 400);
		const old = getVehicle(game.vehicleId);
		const cost = round2(Math.max(0, vehicle.price - tradeInValue(old)));
		if (game.money < cost) throw new GameActionError(`You need ${formatMoney(cost)}`, 409);

		const spent = spendTime(game, BUY_VEHICLE_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				vehicleId: vehicle.id,
				vehicleCostDueDay: vehicle.weeklyCost > 0 ? game.day + VEHICLE_COST_PERIOD_DAYS : null,
				money: round2(game.money - cost),
				...NO_ENCOUNTER,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(
			updated,
			'transport',
			old
				? `Traded in your ${old.name.toLowerCase()} for a ${vehicle.name.toLowerCase()}. ${formatMoney(cost)} paid.`
				: `Bought a ${vehicle.name.toLowerCase()} for ${formatMoney(cost)}. Getting around takes ${vehicle.travelMinutes} minutes now.`,
			'good'
		);
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Buy an outfit at the clothing store and put it on. Takes SHOPPING_HOURS. */
	async buyOutfit(gameId: number, userId: number, outfitId: string): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const outfit = getOutfit(outfitId);
		if (outfit.id !== outfitId) throw new GameActionError('No such outfit', 400);
		const store = getLocation(CLOTHING_STORE_ID);
		if (game.locationId !== CLOTHING_STORE_ID) throw new GameActionError(`Clothes are sold at ${store.name}`, 400);
		if (!isOpenAt(store, game.hour)) throw new GameActionError(`${store.name} is closed`, 409);
		const owned = parseWardrobe(game.wardrobe);
		if (owned.includes(outfit.id)) throw new GameActionError('You already own that', 400);
		if (game.money < outfit.price) throw new GameActionError(`You need ${formatMoney(outfit.price)}`, 409);

		const spent = spendTime(game, SHOPPING_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				outfitId: outfit.id,
				wardrobe: JSON.stringify([...owned, outfit.id]),
				money: round2(game.money - outfit.price),
				...NO_ENCOUNTER,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'wardrobe', `Bought ${outfit.name.toLowerCase()} for ${formatMoney(outfit.price)} and wore it out of the shop.`, 'good');
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Change into an outfit you own, at home (or the bench, without one). Takes no time. */
	async wear(gameId: number, userId: number, outfitId: string): Promise<{ game: Game } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (!parseWardrobe(game.wardrobe).includes(outfitId)) throw new GameActionError("You don't own that", 400);
		if (game.locationId !== sleepPlaceId(game.homeId)) throw new GameActionError('You change clothes at home', 400);
		const [updated] = await db
			.update(games)
			.set({ outfitId, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated };
	}

	/**
	 * Take part in an event that's on where you are (perform, play the quiz,
	 * join the run): once per occurrence. Costs its minutes (and any entry
	 * fee), trains its skill, maybe pays, and rolls for an encounter like
	 * waiting: it's a crowd.
	 */
	async joinEvent(
		gameId: number,
		userId: number,
		eventId: string
	): Promise<(ActionResult & { earned: number; outcome: string }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const event = getEvent(eventId);
		if (!event?.action) throw new GameActionError('Nothing to join there', 400);
		const action = event.action;
		const place = getLocation(event.locationId);
		if (game.locationId !== event.locationId) throw new GameActionError(`${event.name} is at ${place.name}`, 400);
		const held = occurrenceDay(event, game.day, game.hour);
		if (held === null) throw new GameActionError(`${event.name} isn't on right now`, 409);
		if (!isOpenAt(place, game.hour)) throw new GameActionError(`${place.name} is closed`, 409);
		if (takenPart(game.eventDone, event, held)) throw new GameActionError(`You've already taken part in this ${event.name.toLowerCase()}`, 409);
		const fee = action.cost ?? 0;
		if (game.money < fee) throw new GameActionError(`It costs ${formatMoney(fee)} to enter`, 409);

		const level = skillLevel(game.skills, action.skill);
		let earned = 0;
		let outcome: string;
		if (action.payout === 'tips') {
			earned = round2((TIPS_BASE + TIPS_PER_LEVEL * level) * (0.5 + Math.random()));
			outcome =
				action.outcome?.done ?? `You played a set at ${event.name}. The tip jar came back with ${formatMoney(earned)}.`;
			// Performing gets you known a little (underworld: reputation)
			await reputationService.bump(game, 'standing', PERFORM_STANDING, `performed at ${event.name}`);
		} else if (action.payout === 'prize') {
			const won = Math.random() < Math.min(1, QUIZ_WIN_BASE + QUIZ_WIN_PER_LEVEL * level);
			earned = won ? (action.prize ?? QUIZ_PRIZE) : 0;
			outcome = won
				? (action.outcome?.done ?? `Your team won ${event.name}! You took home ${formatMoney(earned)}.`)
				: (action.outcome?.lost ?? `You played ${event.name} and didn't place. Next time.`);
		} else {
			outcome = action.outcome?.done ?? `You did the ${event.name.toLowerCase()}.`;
		}
		outcome = outcome.replace('{amount}', () => formatMoney(earned));

		const spent = spendTime(game, action.minutes);
		const xp = await lifeService.gainSkill(game, action.skill, action.xp);
		const [updated] = await db
			.update(games)
			.set({
				money: round2(game.money - fee + earned),
				skills: xp.skills,
				eventDone: withTakenPart(game.eventDone, event, held),
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'event', outcome, earned > fee ? 'good' : 'neutral');
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, earned, outcome };
	}

	/** The latest weekly recaps, newest first. */
	async recaps(gameId: number, limit = 4): Promise<WeeklyRecap[]> {
		return db
			.select()
			.from(weeklyRecaps)
			.where(eq(weeklyRecaps.gameId, gameId))
			.orderBy(desc(weeklyRecaps.week))
			.limit(limit);
	}

	private recapsInFlight = new Set<string>();

	/**
	 * Write "your week" for `week` from that week's feed and memories, on the
	 * Content LLM (`content_weekly_recap.txt`). In the background: failures are
	 * logged, nothing else. Skipped for a quiet week (nothing in the feed).
	 */
	async writeRecap(game: Game, userId: number, week: number): Promise<void> {
		const key = `${game.id}:${week}`;
		if (this.recapsInFlight.has(key)) return;
		this.recapsInFlight.add(key);
		try {
			const [existing] = await db
				.select({ id: weeklyRecaps.id })
				.from(weeklyRecaps)
				.where(and(eq(weeklyRecaps.gameId, game.id), eq(weeklyRecaps.week, week)))
				.limit(1);
			if (existing) return;
			const first = (week - 1) * DAYS_PER_WEEK + 1;
			const last = week * DAYS_PER_WEEK;
			const events = await db
				.select()
				.from(lifeEvents)
				.where(and(eq(lifeEvents.gameId, game.id), gte(lifeEvents.day, first), lte(lifeEvents.day, last)))
				.orderBy(lifeEvents.id);
			if (events.length === 0) return;
			const memories = (await memoryService.getMemories(game.id))
				.filter((m) => m.day !== null && m.day >= first && m.day <= last)
				.reverse();

			const userName = (await personaService.getActiveUserInfo(userId)).name;
			const feed = events.map((e) => `- ${weekdayLabel(e.day)}, ${timeLabel(e.hour, e.minute)}: ${e.text}`).join('\n');
			const met = memories.map((m) => `- ${m.characterName}: ${m.summary}`).join('\n');
			const prompt = (await readPrompt('content_weekly_recap'))
				.replace(/\{\{user\}\}/gi, () => userName)
				.replace(/\{\{city\}\}/gi, () => game.cityName)
				.replace(/\{\{week\}\}/gi, () => String(week))
				.replace(/\{\{people\}\}/gi, () => met || '(nobody memorable)')
				.replace(/\{\{feed\}\}/gi, () => feed);

			const settings = await contentLlmSettingsService.getUserSettings(userId);
			const result = await callLlm({
				messages: [{ role: 'user', content: prompt }],
				settings,
				logType: 'content-weekly_recap',
				logCharacterName: 'Content LLM'
			});
			const text = result.content.trim();
			if (!text) throw new Error('empty recap');
			await db.insert(weeklyRecaps).values({ gameId: game.id, week, text, createdAt: new Date() });
		} catch (error) {
			console.error(`📰 Weekly recap for week ${week} failed:`, error instanceof Error ? error.message : error);
		} finally {
			this.recapsInFlight.delete(key);
		}
	}
}

export const cityLifeService = new CityLifeService();

/**
 * The daily headline, once a day into the feed, stamped at NEWS_HOUR (or now,
 * if it's earlier than that on the day itself). Catches up on every day missed.
 */
registerCatchUp('news', async (game) => {
	if (game.newsLoggedDay >= game.day) return;
	for (let day = Math.max(1, game.newsLoggedDay + 1); day <= game.day; day++) {
		const headline = headlineFor(game.id, day);
		const note =
			headline.effect === 'strike'
				? ` Without your own wheels, getting around takes ${STRIKE_EXTRA_MINUTES} minutes longer today.`
				: headline.effect === 'heatwave'
					? ' You tire faster in this heat.'
					: headline.effect === 'rain'
						? ' Hardly anyone will be out in the park.'
						: '';
		const at =
			day < game.day || game.hour >= NEWS_HOUR
				? { day, hour: NEWS_HOUR, minute: 0 }
				: { day, hour: game.hour, minute: game.minute };
		// Only days that change something go in the feed (Today's paper shows every headline)
		if (headline.effect) {
			await lifeService.log(game, 'news', `${headlineText(game.id, day, game.cityName)}${note}`, 'bad', at);
		}
	}
	return { newsLoggedDay: game.day };
});

/**
 * A car's running costs, every VEHICLE_COST_PERIOD_DAYS from when you bought
 * it. Can't pay: it's towed and sold, you get its trade-in value less the bill.
 */
registerCatchUp('vehicle', async (game) => {
	const vehicle = getVehicle(game.vehicleId);
	if (!vehicle || vehicle.weeklyCost <= 0 || game.vehicleCostDueDay === null) return;
	let money = game.money;
	let vehicleId: string | null = game.vehicleId;
	let due = game.vehicleCostDueDay;
	if (game.day < due) return;
	while (vehicleId && game.day >= due) {
		const at = { day: due, hour: 0, minute: 0 };
		if (money >= vehicle.weeklyCost) {
			money = round2(money - vehicle.weeklyCost);
			await lifeService.log(game, 'transport', `Running costs for your ${vehicle.name.toLowerCase()}: ${formatMoney(vehicle.weeklyCost)}.`, 'neutral', at);
			due += VEHICLE_COST_PERIOD_DAYS;
			continue;
		}
		const back = round2(tradeInValue(vehicle) - vehicle.weeklyCost);
		money = round2(money + back);
		vehicleId = null;
		await lifeService.log(
			game,
			'transport',
			`Couldn't cover your ${vehicle.name.toLowerCase()}'s running costs: it was towed and sold. ${formatMoney(back)} came back to you after the bills.`,
			'bad',
			at
		);
	}
	return { money, vehicleId, vehicleCostDueDay: vehicleId ? due : null };
});

/**
 * On each new week, recap the one just finished (in the background, never
 * awaited). `recapWeek` moves on at once, so a failed recap isn't retried.
 */
registerCatchUp('weekly-recap', async (game, userId) => {
	const week = weekOf(game.day);
	if (week <= game.recapWeek) return;
	cityLifeService.writeRecap(game, userId, week - 1);
	return { recapWeek: week };
});
