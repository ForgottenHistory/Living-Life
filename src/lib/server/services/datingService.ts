import { db } from '../db';
import { blockedContacts, characters, contacts, conversations, datingAdmirers, datingBios, datingSwipes, games } from '../db/schema';
import type { Game } from '../db/schema';
import { and, count, desc, eq, gt, gte, inArray, lte } from 'drizzle-orm';
import { gameService } from './gameService';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { personaService } from './personaService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { readPrompt } from '../prompts';
import { seeded } from '$lib/game/news';
import { BIO_PREFETCH, DATING_APP_NAME, matchChance, trimBio } from '$lib/game/apps';
import { absMinutes } from '$lib/game/jobs';
import { DAYS_PER_WEEK, HOURS_PER_DAY, MINUTES_PER_DAY, MINUTES_PER_HOUR, weekdayLabel } from '$lib/game/clock';
import { formatMoney } from '$lib/game/money';
import {
	ADMIRER_DAILY_RATE,
	BOOST_ADMIRER_SHARE,
	BOOST_MINUTES,
	INTRO_DISCOUNT,
	SPARK_TIERS,
	boostMinutesLeft,
	firstPayment,
	getPack,
	isPlanWeeks,
	minutesUntilSwipesReset,
	planPrice,
	sparkMatchChance,
	sparkTier,
	sparkWeek,
	type SparkTierId
} from '$lib/game/spark';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A card in the Spark deck. */
export interface DatingProfile {
	characterId: number;
	name: string;
	image: string | null;
	bio: string;
	/** The bio is the Content LLM's (else a trimmed description). */
	written: boolean;
	/** They've already liked you. Only sent on a tier that shows Likes You. */
	likesYou: boolean;
}

/** Someone in the Likes You list (only sent on a tier that shows it). */
export interface DatingAdmirer {
	characterId: number;
	name: string;
	image: string | null;
	day: number;
	hour: number;
	minute: number;
}

/** Where your account stands: the plan, what's left today and this week. */
export interface SparkStatus {
	tier: SparkTierId;
	planWeeks: number;
	/** The day the plan renews (or ends, with auto-renew off). Null on free. */
	renewDay: number | null;
	autoRenew: boolean;
	introUsed: boolean;
	/** Swipes left today (null = unlimited). */
	swipesLeft: number | null;
	/** Minutes until the daily swipes come back. */
	swipesResetIn: number;
	/** Super Likes you can use now: the week's left plus bought ones. */
	superLikesLeft: number;
	boosts: number;
	/** Minutes left on the running Boost (0 = none). */
	boostMinutesLeft: number;
	/** Your last swipe was a pass, and the plan has Rewind (or would have). */
	lastWasPass: boolean;
	/** Every swipe you've made in this life (the ads count these). */
	swipes: number;
	/** People who liked you and are still in your deck. */
	likesYouCount: number;
}

/** Someone you matched with, for the matches list. */
export interface DatingMatch {
	characterId: number;
	name: string;
	image: string | null;
	day: number;
	hour: number;
	minute: number;
}

/** The card's description as a string, preferring the edited column. */
function descriptionOf(character: { description: string | null; cardData: string }): string {
	if (character.description) return character.description;
	try {
		const parsed = JSON.parse(character.cardData);
		const card = parsed.data ?? parsed;
		return typeof card.description === 'string' ? card.description : '';
	} catch {
		return '';
	}
}

/**
 * Spark, the dating app: profiles are library characters you haven't met in
 * this life. Swiping takes no time. A like matches with `matchChance(game)`;
 * a match goes into your phone (`contactService.addMatch`) with a notice in
 * the thread, so texting and Plan a meetup work as for anyone you've met.
 */
class DatingService {
	/** Characters whose bio the LLM is writing right now, or failed on this run. */
	private biosTried = new Set<number>();
	private loggedBioFailure = false;

	/**
	 * Everyone in the library you haven't met, matched with, got the number of
	 * or swiped yet in this life, in a fixed per-life order.
	 */
	private async pool(game: Game, userId: number) {
		const library = await db
			.select({
				id: characters.id,
				name: characters.name,
				description: characters.description,
				cardData: characters.cardData,
				image: characters.imageData,
				thumbnail: characters.thumbnailData
			})
			.from(characters)
			.where(eq(characters.userId, userId));
		if (library.length === 0) return [];

		const exclude = new Set<number>();
		for (const row of await db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id))) exclude.add(row.id);
		for (const row of await db.select({ id: datingSwipes.characterId }).from(datingSwipes).where(eq(datingSwipes.gameId, game.id))) exclude.add(row.id);
		for (const row of await db.select({ id: blockedContacts.characterId }).from(blockedContacts).where(eq(blockedContacts.gameId, game.id))) exclude.add(row.id);
		// Any conversation with them in this life (an encounter) is having met
		for (const row of await db.select({ id: conversations.characterId }).from(conversations).where(eq(conversations.gameId, game.id))) {
			if (row.id !== null) exclude.add(row.id);
		}
		// Who you're with right now is right here, not on an app
		if (game.encounterCharacterId !== null) exclude.add(game.encounterCharacterId);

		const pool = library.filter((c) => !exclude.has(c.id));
		const order = new Map(pool.map((c) => [c.id, seeded('spark', game.id, c.id)()]));
		pool.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
		return pool;
	}

	/** Who liked you, newest first: rows for everyone, whether still in the deck or not. */
	private async admirerRows(gameId: number) {
		return db.select().from(datingAdmirers).where(eq(datingAdmirers.gameId, gameId)).orderBy(desc(datingAdmirers.id));
	}

	/**
	 * The deck (see `pool`). Asks the Content LLM (in the background) for the
	 * next few missing bios. `likesYou` is only set on a tier that shows it.
	 */
	async profiles(game: Game, userId: number): Promise<DatingProfile[]> {
		const pool = await this.pool(game, userId);
		if (pool.length === 0) return [];
		const showLikes = sparkTier(game.sparkTier).likesYou;
		const admirers = showLikes ? new Set((await this.admirerRows(game.id)).map((a) => a.characterId)) : new Set<number>();

		const ids = pool.map((c) => c.id);
		const bios = new Map((await db.select().from(datingBios).where(inArray(datingBios.characterId, ids))).map((b) => [b.characterId, b.bio]));

		const profiles = pool.map((c) => {
			const written = bios.get(c.id);
			return {
				characterId: c.id,
				name: c.name,
				image: c.image || c.thumbnail,
				bio: written ?? trimBio(descriptionOf(c), c.name),
				written: !!written,
				likesYou: admirers.has(c.id)
			};
		});

		const missing = pool.filter((c) => !bios.has(c.id) && !this.biosTried.has(c.id)).slice(0, BIO_PREFETCH);
		for (const c of missing) this.writeBio(c, userId);
		return profiles;
	}

	/**
	 * The Likes You list: who liked you and is still in your deck, newest
	 * first. Everyone gets the count; only a tier with `likesYou` gets the
	 * people (names and faces aren't sent otherwise).
	 */
	async likesYou(game: Game, deck: DatingProfile[]): Promise<{ count: number; people: DatingAdmirer[] }> {
		const inDeck = new Map(deck.map((p) => [p.characterId, p]));
		const rows = (await this.admirerRows(game.id)).filter((a) => inDeck.has(a.characterId));
		if (!sparkTier(game.sparkTier).likesYou) return { count: rows.length, people: [] };
		return {
			count: rows.length,
			people: rows.map((a) => {
				const p = inDeck.get(a.characterId)!;
				return { characterId: a.characterId, name: p.name, image: p.image, day: a.day, hour: a.hour, minute: a.minute };
			})
		};
	}

	/** Swipes made today, likes and passes (Super Likes aren't counted), and Super Likes used this week. */
	private async usage(game: Game) {
		const [likes] = await db
			.select({ n: count() })
			.from(datingSwipes)
			.where(and(eq(datingSwipes.gameId, game.id), eq(datingSwipes.superLike, false), eq(datingSwipes.day, game.day)));
		const week = sparkWeek(game.day);
		const [supers] = await db
			.select({ n: count() })
			.from(datingSwipes)
			.where(
				and(
					eq(datingSwipes.gameId, game.id),
					eq(datingSwipes.superLike, true),
					gte(datingSwipes.day, (week - 1) * DAYS_PER_WEEK + 1),
					lte(datingSwipes.day, week * DAYS_PER_WEEK)
				)
			);
		const tier = sparkTier(game.sparkTier);
		return {
			swipesToday: likes.n,
			/** The plan's Super Likes left this week (bought ones are on the game). */
			weeklySuperLeft: Math.max(0, tier.superLikesPerWeek - supers.n)
		};
	}

	/** Where your account stands, for the app. */
	async status(game: Game, likesYouCount: number): Promise<SparkStatus> {
		const tier = sparkTier(game.sparkTier);
		const { swipesToday, weeklySuperLeft } = await this.usage(game);
		const [last] = await db
			.select({ liked: datingSwipes.liked })
			.from(datingSwipes)
			.where(eq(datingSwipes.gameId, game.id))
			.orderBy(desc(datingSwipes.id))
			.limit(1);
		const [swipes] = await db.select({ n: count() }).from(datingSwipes).where(eq(datingSwipes.gameId, game.id));
		return {
			tier: tier.id,
			planWeeks: game.sparkPlanWeeks,
			renewDay: tier.id === 'free' ? null : game.sparkRenewDay,
			autoRenew: game.sparkAutoRenew,
			introUsed: game.sparkIntroUsed,
			swipesLeft: tier.dailySwipes === null ? null : Math.max(0, tier.dailySwipes - swipesToday),
			swipesResetIn: minutesUntilSwipesReset(game.hour, game.minute),
			superLikesLeft: weeklySuperLeft + game.sparkSuperLikes,
			boosts: game.sparkBoosts,
			boostMinutesLeft: boostMinutesLeft(game),
			lastWasPass: last !== undefined && !last.liked,
			swipes: swipes.n,
			likesYouCount
		};
	}

	/** Write and cache a bio on the Content LLM. Background; a failure is logged once and leaves the trimmed one. */
	private writeBio(character: { id: number; name: string; description: string | null; cardData: string }, userId: number): void {
		this.biosTried.add(character.id);
		(async () => {
			const description = descriptionOf(character);
			if (!description.trim()) return;
			const prompt = (await readPrompt('content_dating_bio'))
				.replace(/\{\{char\}\}/gi, () => character.name)
				.replace(/\{\{app\}\}/gi, () => DATING_APP_NAME)
				.replace(/\{\{description\}\}/gi, () => description.replace(/\{\{char\}\}/gi, character.name).replace(/\{\{user\}\}/gi, 'someone'));
			const settings = await contentLlmSettingsService.getUserSettings(userId);
			const result = await callLlm({
				messages: [{ role: 'user', content: prompt }],
				settings,
				logType: 'content-dating_bio',
				logCharacterName: character.name
			});
			const bio = result.content.trim().replace(/^["']|["']$/g, '');
			if (!bio) throw new Error('empty bio');
			await db.insert(datingBios).values({ characterId: character.id, bio }).onConflictDoUpdate({ target: datingBios.characterId, set: { bio } });
		})().catch((error) => {
			if (!this.loggedBioFailure) {
				this.loggedBioFailure = true;
				console.error('💘 Spark bios: the Content LLM failed, profiles show trimmed descriptions:', error instanceof Error ? error.message : error);
			}
		});
	}

	/** Everyone you matched with in this life, newest first. */
	async matches(gameId: number): Promise<DatingMatch[]> {
		const rows = await db
			.select({
				characterId: datingSwipes.characterId,
				name: characters.name,
				image: characters.imageData,
				thumbnail: characters.thumbnailData,
				day: datingSwipes.day,
				hour: datingSwipes.hour,
				minute: datingSwipes.minute,
				id: datingSwipes.id
			})
			.from(datingSwipes)
			.innerJoin(characters, eq(characters.id, datingSwipes.characterId))
			.where(and(eq(datingSwipes.gameId, gameId), eq(datingSwipes.matched, true)));
		return rows
			.sort((a, b) => b.id - a.id)
			.map((m) => ({ characterId: m.characterId, name: m.name, image: m.thumbnail || m.image, day: m.day, hour: m.hour, minute: m.minute }));
	}

	/**
	 * Like, Super Like or pass on a profile. Takes no time. A free account's
	 * swipes run out for the day; a Super Like uses the week's or a bought
	 * one. Someone who already liked you always matches; otherwise a like
	 * matches at `sparkMatchChance`. A match goes into your phone, with a
	 * notice in the thread and a Lately line.
	 */
	async swipe(gameId: number, userId: number, characterId: number, like: boolean, superLike: boolean) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (!Number.isInteger(characterId)) throw new GameActionError('Pick a profile', 400);
		if (superLike) like = true;
		const deck = await this.profiles(game, userId);
		const profile = deck.find((p) => p.characterId === characterId);
		if (!profile) throw new GameActionError("That profile isn't in your deck", 409);

		const tier = sparkTier(game.sparkTier);
		const { swipesToday, weeklySuperLeft } = await this.usage(game);
		if (!superLike && tier.dailySwipes !== null && swipesToday >= tier.dailySwipes) {
			throw new GameActionError("You're out of swipes for today. Get unlimited swipes with Spark Plus.", 409);
		}
		if (superLike && weeklySuperLeft === 0 && game.sparkSuperLikes <= 0) {
			throw new GameActionError('No Super Likes left. Buy more, or wait for next week.', 409);
		}

		const [admirer] = await db
			.select({ id: datingAdmirers.id })
			.from(datingAdmirers)
			.where(and(eq(datingAdmirers.gameId, gameId), eq(datingAdmirers.characterId, characterId)));
		const likedYou = admirer !== undefined;
		const chance = sparkMatchChance(game, { superLike, priority: tier.priority, boosted: boostMinutesLeft(game) > 0 });
		const matched = like && (likedYou || Math.random() < chance);
		const inserted = await db
			.insert(datingSwipes)
			.values({ gameId, characterId, liked: like, matched, superLike, day: game.day, hour: game.hour, minute: game.minute })
			.onConflictDoNothing()
			.returning({ id: datingSwipes.id });
		// A double click: the first swipe stands
		if (inserted.length === 0) throw new GameActionError('Already swiped', 409);
		// The week's Super Likes go first, then bought ones
		if (superLike && weeklySuperLeft === 0) {
			await db
				.update(games)
				.set({ sparkSuperLikes: game.sparkSuperLikes - 1 })
				.where(and(eq(games.id, gameId), gt(games.sparkSuperLikes, 0)));
		}

		if (matched) {
			await contactService.addMatch(game, characterId);
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			await textService.notice(
				userId,
				characterId,
				superLike
					? `[${userName} super liked ${profile.name} on ${DATING_APP_NAME}, and they matched]`
					: `[${userName} and ${profile.name} matched on ${DATING_APP_NAME}]`
			);
			await lifeService.log(game, 'dating', `You matched with ${profile.name} on ${DATING_APP_NAME}. Say hi.`, 'good');
		}
		return { matched, name: profile.name, superLike, likedYou: likedYou && like };
	}

	/** Undo your last swipe if it was a pass (a paid tier's Rewind). Takes no time. */
	async rewind(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (!sparkTier(game.sparkTier).rewind) throw new GameActionError('Rewind comes with Spark Plus', 409);
		const [last] = await db
			.select()
			.from(datingSwipes)
			.where(eq(datingSwipes.gameId, gameId))
			.orderBy(desc(datingSwipes.id))
			.limit(1);
		// Only passes: undoing a like that didn't match would be a free reroll
		if (!last || last.liked) throw new GameActionError('Only a pass can be undone', 409);
		await db.delete(datingSwipes).where(eq(datingSwipes.id, last.id));
		return { characterId: last.characterId };
	}

	/**
	 * Use a Boost: for BOOST_MINUTES your likes match more often, and starting
	 * it shows you to your whole deck at once, so some of them like you.
	 * Takes no time.
	 */
	async boost(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (boostMinutesLeft(game) > 0) throw new GameActionError('A Boost is already running', 409);
		if (game.sparkBoosts <= 0) throw new GameActionError('No Boosts left. Buy one in Premium.', 409);
		const now = absMinutes(game.day, game.hour, game.minute);
		const [updated] = await db
			.update(games)
			.set({ sparkBoosts: game.sparkBoosts - 1, sparkBoostUntil: now + BOOST_MINUTES, updatedAt: new Date() })
			.where(and(eq(games.id, gameId), gt(games.sparkBoosts, 0)))
			.returning();
		if (!updated) throw new GameActionError('No Boosts left', 409);

		const pool = await this.pool(game, userId);
		const chance = matchChance(game) * BOOST_ADMIRER_SHARE;
		const newLikes = await this.addAdmirers(
			game.id,
			pool.filter(() => Math.random() < chance).map((c) => c.id),
			game
		);
		await lifeService.log(
			game,
			'dating',
			newLikes > 0
				? `Boosted your ${DATING_APP_NAME} profile: ${newLikes} new ${newLikes === 1 ? 'like' : 'likes'}.`
				: `Boosted your ${DATING_APP_NAME} profile. Nobody new liked you.`,
			newLikes > 0 ? 'good' : 'neutral'
		);
		return { newLikes, seenBy: pool.length };
	}

	/** Add people to the Likes You list (once each); returns how many were new. */
	private async addAdmirers(gameId: number, ids: number[], at: { day: number; hour: number; minute: number }): Promise<number> {
		if (ids.length === 0) return 0;
		const inserted = await db
			.insert(datingAdmirers)
			.values(ids.map((characterId) => ({ gameId, characterId, day: at.day, hour: at.hour, minute: at.minute })))
			.onConflictDoNothing()
			.returning({ id: datingAdmirers.id });
		return inserted.length;
	}

	/**
	 * Start a paid plan (or switch to another, which starts a new period now:
	 * no refund for the time left, like the real thing). The first payment
	 * ever gets the new-member offer. Takes no time; renews by itself.
	 */
	async subscribe(gameId: number, userId: number, tierId: unknown, weeks: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const tier = SPARK_TIERS.find((t) => t.id === tierId);
		if (!tier) throw new GameActionError('No such plan', 400);
		if (!isPlanWeeks(weeks)) throw new GameActionError('Pick a plan length', 400);
		if (game.sparkTier === tier.id && game.sparkPlanWeeks === weeks) throw new GameActionError(`You're already on ${tier.name}`, 409);
		const cost = firstPayment(tier, weeks, game.sparkIntroUsed);
		if (game.money < cost) throw new GameActionError(`${tier.name} costs ${formatMoney(cost)}`, 409);

		const renewDay = game.day + weeks * DAYS_PER_WEEK;
		const [updated] = await db
			.update(games)
			.set({
				sparkTier: tier.id,
				sparkPlanWeeks: weeks,
				sparkRenewDay: renewDay,
				sparkAutoRenew: true,
				sparkIntroUsed: true,
				sparkBoosts: game.sparkBoosts + tier.boostsPerWeek * weeks,
				money: round2(game.money - cost),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		const price = planPrice(tier, weeks);
		const period = weeks === 1 ? 'a week' : `every ${weeks} weeks`;
		await lifeService.log(
			updated,
			'dating',
			game.sparkIntroUsed
				? `Subscribed to ${tier.name}: ${formatMoney(cost)} ${period}, renewing by itself.`
				: `Subscribed to ${tier.name}: ${formatMoney(cost)} for now (${Math.round(INTRO_DISCOUNT * 100)}% off for new members), then ${formatMoney(price)} ${period}, renewing by itself.`,
			'neutral'
		);
		return { game: updated, paid: cost };
	}

	/** Turn auto-renew off (cancel: the plan runs to its end) or back on. Takes no time. */
	async setAutoRenew(gameId: number, userId: number, on: boolean) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const tier = sparkTier(game.sparkTier);
		if (tier.id === 'free' || game.sparkRenewDay === null) throw new GameActionError("You're not subscribed", 409);
		const [updated] = await db.update(games).set({ sparkAutoRenew: on, updatedAt: new Date() }).where(eq(games.id, gameId)).returning();
		if (!on) {
			await lifeService.log(
				updated,
				'dating',
				`Cancelled ${tier.name}. It runs until ${weekdayLabel(game.sparkRenewDay)} (day ${game.sparkRenewDay}).`,
				'neutral'
			);
		}
		return { game: updated };
	}

	/** Buy a pack of Super Likes or Boosts. Takes no time. */
	async buyPack(gameId: number, userId: number, packId: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const pack = typeof packId === 'string' ? getPack(packId) : null;
		if (!pack) throw new GameActionError('No such pack', 400);
		if (game.money < pack.price) throw new GameActionError(`That costs ${formatMoney(pack.price)}`, 409);
		const [updated] = await db
			.update(games)
			.set({
				money: round2(game.money - pack.price),
				...(pack.kind === 'boost' ? { sparkBoosts: game.sparkBoosts + pack.count } : { sparkSuperLikes: game.sparkSuperLikes + pack.count }),
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated };
	}

	/**
	 * The `spark` catch-up: renew (or end) the plan on its day, and roll who
	 * liked you in each hour since the last run (your match chance ×
	 * ADMIRER_DAILY_RATE a day per person in your deck), with one Lately line
	 * for the new likes. The first run only starts the clock.
	 */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		const set: Partial<Game> = {};
		let current = game;

		// Renewals, each on its day (a long absence can cover several)
		let tier = sparkTier(game.sparkTier);
		let money = game.money;
		let renewDay = game.sparkRenewDay;
		let boosts = game.sparkBoosts;
		while (tier.id !== 'free' && renewDay !== null && game.day >= renewDay) {
			const at = { day: renewDay, hour: 0, minute: 0 };
			const price = planPrice(tier, game.sparkPlanWeeks);
			if (game.sparkAutoRenew && money >= price) {
				money = round2(money - price);
				renewDay += game.sparkPlanWeeks * DAYS_PER_WEEK;
				boosts += tier.boostsPerWeek * game.sparkPlanWeeks;
				await lifeService.log(game, 'dating', `${tier.name} renewed: ${formatMoney(price)}.`, 'neutral', at);
				continue;
			}
			await lifeService.log(
				game,
				'dating',
				game.sparkAutoRenew
					? `${DATING_APP_NAME} couldn't take ${formatMoney(price)} for ${tier.name}: payment declined. You're back on the free plan.`
					: `Your ${tier.name} ended. You're back on the free plan.`,
				game.sparkAutoRenew ? 'bad' : 'neutral',
				at
			);
			tier = sparkTier(null);
			renewDay = null;
		}
		if (renewDay !== game.sparkRenewDay) {
			Object.assign(set, { sparkTier: tier.id === 'free' ? null : tier.id, sparkRenewDay: renewDay, money, sparkBoosts: boosts });
			if (tier.id === 'free') set.sparkAutoRenew = true;
			current = { ...game, ...set };
		}

		// People liking you while you were away
		const now = absMinutes(game.day, game.hour, game.minute);
		if (game.sparkCheckedTo === 0) {
			set.sparkCheckedTo = now;
		} else if (now > game.sparkCheckedTo) {
			const firstHour = Math.floor(game.sparkCheckedTo / MINUTES_PER_HOUR) + 1;
			const lastHour = Math.floor(now / MINUTES_PER_HOUR);
			if (lastHour >= firstHour) {
				const already = new Set((await this.admirerRows(game.id)).map((a) => a.characterId));
				const pool = (await this.pool(current, userId)).filter((c) => !already.has(c.id));
				const chance = (matchChance(current) * ADMIRER_DAILY_RATE) / HOURS_PER_DAY;
				let added = 0;
				for (const c of pool) {
					// The first hour they like you in, if any
					for (let h = firstHour; h <= lastHour; h++) {
						if (Math.random() >= chance) continue;
						const minuteOfHour = Math.floor(Math.random() * MINUTES_PER_HOUR);
						const at = Math.min(now, h * MINUTES_PER_HOUR + minuteOfHour);
						const day = Math.floor(at / MINUTES_PER_DAY) + 1;
						const inDay = at % MINUTES_PER_DAY;
						added += await this.addAdmirers(game.id, [c.id], {
							day,
							hour: Math.floor(inDay / MINUTES_PER_HOUR),
							minute: inDay % MINUTES_PER_HOUR
						});
						break;
					}
				}
				if (added > 0) {
					const who = added === 1 ? 'Someone' : `${added} people`;
					await lifeService.log(
						current,
						'dating',
						tier.likesYou
							? `${who} liked you on ${DATING_APP_NAME}. Have a look in Likes You.`
							: `${who} liked you on ${DATING_APP_NAME}. See who with Spark Gold.`,
						'good'
					);
				}
			}
			set.sparkCheckedTo = now;
		}
		if (Object.keys(set).length > 0) return set;
	}
}

export const datingService = new DatingService();

registerCatchUp('spark', (game, userId) => datingService.catchUp(game, userId));
