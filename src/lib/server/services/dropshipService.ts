import { randomInt } from 'node:crypto';
import { db } from '../db';
import { games, hackers, shopDays, shopListings, shopMessages, shops } from '../db/schema';
import { and, asc, count, desc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import type { Game, Hacker, Shop, ShopListing } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { computerService } from './computerService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { DAYS_PER_WEEK } from '$lib/game/clock';
import { formatMoney } from '$lib/game/money';
import { spendTime } from '$lib/game/needs';
import type { SkillId } from '$lib/game/skills';
import { addHeat } from '$lib/game/underworld';
import { veil } from '$lib/game/undertow';
import {
	AD_BUDGETS,
	AD_MINUTES,
	AD_XP,
	COMMENT_DAYS,
	COPYCAT_DAYS,
	LISTING_MINUTES,
	LISTING_XP,
	PAYOUT_DAYS,
	PRODUCTS,
	RATING_START,
	REVIEW_CHANCE,
	SAMPLE_DAYS,
	SAMPLE_POSTAGE,
	SEIZE_FROZEN_DAYS,
	SEIZE_HEAT,
	SHADY_SUPPLIERS,
	SHOP_APP_NAME,
	SHOP_FEE,
	SHOP_NAME_MAX,
	SHOP_OPEN_COST,
	SHOP_OPEN_MINUTES,
	SUPPLIERS,
	TAKEDOWN,
	TICKET_CHANCE,
	TICKET_DAYS,
	TICKET_STARS,
	TICKET_XP,
	adComments,
	copycats,
	customerName,
	excuseChance,
	expectedDay,
	expectedStars,
	getAngle,
	getAudience,
	getProduct,
	getSupplier,
	getTicket,
	itemName,
	pickTicket,
	qualityOf,
	qualityWord,
	returnRate,
	reviewText,
	rollAd,
	rollOrders,
	rollShare,
	rollStars,
	seizeChance,
	supplierProblem,
	ticketText,
	trendWord,
	unitCost,
	wearWord,
	withReview,
	type Ad,
	type AngleId,
	type AudienceId,
	type Product,
	type Supplier
} from '$lib/game/dropship';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;
/** Days of numbers the app shows. */
const HISTORY_DAYS = 28;
/** Reviews and answered customers the app shows. */
const MESSAGES_SHOWN = 40;

const sampleKey = (product: Product, supplier: Supplier) => `${product.id}:${supplier.id}`;
const contactsOf = (shop: Shop) => JSON.parse(shop.contacts) as string[];
const samplesOf = (shop: Shop) => JSON.parse(shop.samples) as Record<string, number>;
const adOf = (row: ShopListing): Ad | null =>
	row.adAudience && row.adAngle ? { audience: row.adAudience as AudienceId, angle: row.adAngle as AngleId, quality: row.adQuality, day: row.adDay } : null;

/**
 * Middleman, your drop shipping shop ($lib/game/dropship.ts). Making things
 * (the shop, a page, an ad) takes time at the computer; prices, budgets and
 * customers can be seen to from the phone. The catch-up `dropship` settles
 * each day once it's over.
 *
 * The view never says what the player is meant to find out: a product's
 * knack, who wants it, or a supplier's quality before a sample is here.
 */
class DropshipService {
	async shop(gameId: number): Promise<Shop | null> {
		const [row] = await db.select().from(shops).where(eq(shops.gameId, gameId)).limit(1);
		return row ?? null;
	}

	private async at(gameId: number, userId: number, desk: boolean): Promise<{ game: Game; shop: Shop } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (desk) computerService.assertAtComputer(game);
		const shop = await this.shop(game.id);
		if (!shop) throw new GameActionError("You don't have a shop", 409);
		return { game, shop };
	}

	private async listing(gameId: number, productId: string): Promise<{ row: ShopListing; product: Product }> {
		const [row] = await db
			.select()
			.from(shopListings)
			.where(and(eq(shopListings.gameId, gameId), eq(shopListings.productId, productId)))
			.limit(1);
		const product = getProduct(productId);
		if (!row || !product) throw new GameActionError("That isn't on your page", 404);
		return { row, product };
	}

	/** A supplier who has this product and will deal with you. */
	private supplierFor(shop: Shop, product: Product, supplierId: unknown): Supplier {
		const supplier = getSupplier(supplierId);
		if (!supplier || !product.from.includes(supplier.id)) throw new GameActionError("They don't have that", 400);
		const problem = supplierProblem(supplier, { ...shop, contacts: contactsOf(shop) });
		if (problem) throw new GameActionError(problem, 409);
		return supplier;
	}

	private price(value: unknown): number {
		if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) throw new GameActionError('Pick a price', 400);
		return cents(value);
	}

	private budget(value: unknown): number {
		if (!(AD_BUDGETS as readonly unknown[]).includes(value)) throw new GameActionError('No such budget', 400);
		return value as number;
	}

	/** The shared end of something made at the desk, as a gig's. */
	private async finish(game: Game, userId: number, minutes: number, set: Partial<Game>): Promise<ActionResult> {
		const spent = spendTime(game, minutes);
		const [updated] = await db
			.update(games)
			.set({
				...set,
				...(spent.passedOut === null ? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set) : NO_ENCOUNTER),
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

	// ── At the computer ──

	/** Register the shop. SHOP_OPEN_MINUTES, mostly the logo. */
	async open(gameId: number, userId: number, rawName: string): Promise<(ActionResult & { outcome: string }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		computerService.assertAtComputer(game);
		const name = rawName.replace(/\s+/g, ' ').trim().slice(0, SHOP_NAME_MAX);
		if (!name) throw new GameActionError('It needs a name', 400);
		if (game.money < SHOP_OPEN_COST) throw new GameActionError(`It's ${formatMoney(SHOP_OPEN_COST)} to register`, 409);
		const made = await db
			.insert(shops)
			.values({ gameId: game.id, name, openedDay: game.day, nextDay: game.day, rating: RATING_START })
			.onConflictDoNothing()
			.returning({ id: shops.gameId });
		if (made.length === 0) throw new GameActionError('You already have a shop', 409);
		await lifeService.log(game, 'business', `Opened an online shop called ${name}. ${formatMoney(SHOP_OPEN_COST)} to register. It sells nothing yet.`, 'good');
		const result = await this.finish(game, userId, SHOP_OPEN_MINUTES, { money: cents(game.money - SHOP_OPEN_COST), shopName: name });
		return { ...result, outcome: `${name} is open. The logo took an hour and it's a circle.` };
	}

	/** Put a product up, without an ad. LISTING_MINUTES, and a little Creativity. */
	async list(gameId: number, userId: number, productId: string, supplierId: string, rawPrice: number): Promise<(ActionResult & { outcome: string }) | null> {
		const at = await this.at(gameId, userId, true);
		if (!at) return null;
		const { game, shop } = at;
		const product = getProduct(productId);
		if (!product) throw new GameActionError('No such product', 400);
		const supplier = this.supplierFor(shop, product, supplierId);
		const made = await db
			.insert(shopListings)
			.values({ gameId: game.id, productId: product.id, supplierId: supplier.id, price: this.price(rawPrice), listedDay: game.day })
			.onConflictDoNothing()
			.returning({ id: shopListings.id });
		if (made.length === 0) throw new GameActionError("It's on your page already", 409);
		const gained = await lifeService.gainSkill(game, 'creativity', LISTING_XP);
		const result = await this.finish(game, userId, LISTING_MINUTES, { skills: gained.skills });
		return { ...result, outcome: `${product.name} is on your page. Nobody will find it without an ad.` };
	}

	/** Make an ad for a product: who it's for, and how it goes about it. Replaces the one it had. AD_MINUTES. */
	async makeAd(
		gameId: number,
		userId: number,
		productId: string,
		audienceId: string,
		angleId: string,
		rawBudget: number
	): Promise<(ActionResult & { outcome: string }) | null> {
		const at = await this.at(gameId, userId, true);
		if (!at) return null;
		const { game } = at;
		const { row, product } = await this.listing(game.id, productId);
		const audience = getAudience(audienceId);
		const angle = getAngle(angleId);
		if (!audience || !angle) throw new GameActionError('Pick who it\'s for and how it goes', 400);
		const budget = this.budget(rawBudget);
		const quality = rollAd(game.skills, chance);
		await db
			.update(shopListings)
			.set({ adAudience: audience.id, adAngle: angle.id, adQuality: quality, adDay: game.day, budget })
			.where(eq(shopListings.id, row.id));
		const gained = await lifeService.gainSkill(game, 'creativity', AD_XP);
		const result = await this.finish(game, userId, AD_MINUTES, { skills: gained.skills });
		const how = quality >= 1.15 ? 'It came out well. You watch it four times.' : quality >= 0.85 ? "It came out fine. It's an advert." : 'It came out badly, and you can hear your fridge in it.';
		return { ...result, outcome: `An ad for the ${itemName(product)}, for ${audience.label.toLowerCase()}. ${how}` };
	}

	// ── From anywhere ──

	/** Change what's up: the price, who supplies it, what its ad is given, or take it down. No time. */
	async change(gameId: number, userId: number, productId: string, to: { price?: unknown; supplierId?: unknown; budget?: unknown; remove?: unknown }): Promise<{ outcome: string } | null> {
		const at = await this.at(gameId, userId, false);
		if (!at) return null;
		const { game, shop } = at;
		const { row, product } = await this.listing(game.id, productId);
		if (to.remove === true) {
			await db.delete(shopListings).where(eq(shopListings.id, row.id));
			return { outcome: `${product.name} is off your page.` };
		}
		const set: Partial<ShopListing> = {};
		if (to.price !== undefined) set.price = this.price(to.price);
		if (to.supplierId !== undefined) set.supplierId = this.supplierFor(shop, product, to.supplierId).id;
		if (to.budget !== undefined) {
			set.budget = this.budget(to.budget);
			if (set.budget > 0 && !adOf(row)) throw new GameActionError('Make an ad first', 409);
		}
		if (Object.keys(set).length === 0) throw new GameActionError('Nothing to change', 400);
		await db.update(shopListings).set(set).where(eq(shopListings.id, row.id));
		return { outcome: `${product.name}: changed.` };
	}

	/** Order one for yourself, to see what your customers would get. Here in SAMPLE_DAYS. */
	async sample(gameId: number, userId: number, productId: string, supplierId: string): Promise<{ outcome: string } | null> {
		const at = await this.at(gameId, userId, false);
		if (!at) return null;
		const { game, shop } = at;
		const product = getProduct(productId);
		if (!product) throw new GameActionError('No such product', 400);
		const supplier = this.supplierFor(shop, product, supplierId);
		const samples = samplesOf(shop);
		const key = sampleKey(product, supplier);
		if (samples[key] !== undefined) throw new GameActionError('You ordered one already', 409);
		const cost = cents(unitCost(product, supplier) + SAMPLE_POSTAGE);
		if (supplier.shady) {
			if (!(await this.payVeil(game.id, cost))) throw new GameActionError(`It's ${veil(cost)}`, 409);
		} else {
			if (game.money < cost) throw new GameActionError(`It's ${formatMoney(cost)}`, 409);
			await db.update(games).set({ money: cents(game.money - cost), updatedAt: new Date() }).where(eq(games.id, game.id));
		}
		samples[key] = game.day + SAMPLE_DAYS;
		await db.update(shops).set({ samples: JSON.stringify(samples) }).where(eq(shops.gameId, game.id));
		return { outcome: `A sample is on its way from ${supplier.name}. It's here in ${SAMPLE_DAYS} days.` };
	}

	/** Answer a customer: their money back, or something you made up. No time. */
	async answer(gameId: number, userId: number, ticketId: number, refund: boolean): Promise<{ outcome: string } | null> {
		const at = await this.at(gameId, userId, false);
		if (!at) return null;
		const { game, shop } = at;
		const mine = and(eq(shopMessages.id, ticketId), eq(shopMessages.gameId, game.id), eq(shopMessages.state, 'open'));
		const [row] = await db.select().from(shopMessages).where(mine).limit(1);
		const ticket = getTicket(row?.ticketId);
		if (!row || !ticket) throw new GameActionError("They've stopped waiting", 409);
		if (refund && game.money < row.price) throw new GameActionError(`You need ${formatMoney(row.price)}`, 409);
		const believed = !refund && chance() < excuseChance(game.skills);
		const state = refund ? ('refunded' as const) : believed ? ('excused' as const) : ('angry' as const);
		const outcome = refund ? `${formatMoney(row.price)} back. They say you are one of the good ones.` : believed ? ticket.believed : ticket.doubted;
		const claimed = await db.update(shopMessages).set({ state, outcome }).where(mine).returning({ id: shopMessages.id });
		if (claimed.length === 0) throw new GameActionError("They've stopped waiting", 409);
		if (state !== 'excused') await db.update(shops).set(withReview(shop, TICKET_STARS[state])).where(eq(shops.gameId, game.id));
		const gained = refund ? null : await lifeService.gainSkill(game, 'charisma' satisfies SkillId, TICKET_XP);
		await db
			.update(games)
			.set({ ...(refund ? { money: cents(game.money - row.price) } : {}), ...(gained ? { skills: gained.skills } : {}), updatedAt: new Date() })
			.where(eq(games.id, game.id));
		return { outcome: state === 'angry' ? `${outcome} One star.` : outcome };
	}

	// ── Undertow ──

	private meetProblem(supplier: Supplier, shop: Shop | null, hacker: Hacker): string | null {
		if (!supplier.shady) return 'No such supplier';
		if (!shop) return `Only talks to people with a shop (${SHOP_APP_NAME})`;
		if (contactsOf(shop).includes(supplier.id)) return 'You know them';
		if (hacker.rep < supplier.shady.minRep) return `Wants ${supplier.shady.minRep} rep first`;
		if (hacker.wallet < supplier.shady.fee) return 'Not enough VEIL';
		return null;
	}

	/** The suppliers without addresses, for Undertow. */
	async shadySuppliers(game: Game, hacker: Hacker) {
		const shop = await this.shop(game.id);
		return SHADY_SUPPLIERS.map((s) => ({
			id: s.id,
			name: s.name,
			from: s.from,
			pitch: s.pitch,
			...s.shady!,
			days: s.days,
			goods: PRODUCTS.filter((p) => p.from.includes(s.id)).map((p) => `${p.emoji} ${p.name}`),
			problem: this.meetProblem(s, shop, hacker)
		}));
	}

	/** Pay for an introduction. They're in Middleman from then on. */
	async meet(game: Game, hacker: Hacker, supplierId: string): Promise<{ outcome: string }> {
		const supplier = getSupplier(supplierId);
		if (!supplier?.shady) throw new GameActionError('No such supplier', 400);
		const shop = await this.shop(game.id);
		const problem = this.meetProblem(supplier, shop, hacker);
		if (problem || !shop) throw new GameActionError(problem ?? 'You need a shop', 409);
		if (!(await this.payVeil(game.id, supplier.shady.fee))) throw new GameActionError('Not enough VEIL', 409);
		await db.update(shops).set({ contacts: JSON.stringify([...contactsOf(shop), supplier.id]) }).where(eq(shops.gameId, game.id));
		return { outcome: `${supplier.name} will supply ${shop.name}. Their things are in ${SHOP_APP_NAME} now, and they're paid from your wallet.` };
	}

	/** Take VEIL from the wallet, if it's there. */
	private async payVeil(gameId: number, amount: number): Promise<boolean> {
		const paid = await db
			.update(hackers)
			.set({ wallet: sql`round(${hackers.wallet} - ${amount}, 2)` })
			.where(and(eq(hackers.gameId, gameId), gte(hackers.wallet, amount)))
			.returning({ id: hackers.gameId });
		return paid.length > 0;
	}

	private async wallet(gameId: number): Promise<number | null> {
		const [row] = await db.select({ wallet: hackers.wallet }).from(hackers).where(eq(hackers.gameId, gameId)).limit(1);
		return row?.wallet ?? null;
	}

	// ── What the app shows ──

	/** Customers waiting for an answer, for the phone's badge. */
	async openTickets(gameId: number): Promise<number> {
		const [row] = await db
			.select({ n: count() })
			.from(shopMessages)
			.where(and(eq(shopMessages.gameId, gameId), eq(shopMessages.state, 'open')));
		return row?.n ?? 0;
	}

	/** Orders of each product over the last COPYCAT_DAYS before `day`. */
	private async recentSales(gameId: number, day: number): Promise<Map<string, number>> {
		const rows = await db
			.select({ productId: shopDays.productId, n: sql<number>`sum(${shopDays.orders})` })
			.from(shopDays)
			.where(and(eq(shopDays.gameId, gameId), gte(shopDays.day, day - COPYCAT_DAYS)))
			.groupBy(shopDays.productId);
		return new Map(rows.map((r) => [r.productId, r.n]));
	}

	async view(game: Game) {
		const shop = await this.shop(game.id);
		if (!shop) return { game, wallet: null, shop: null };
		const contacts = contactsOf(shop);
		const samples = samplesOf(shop);
		const listings = await db.select().from(shopListings).where(eq(shopListings.gameId, game.id)).orderBy(asc(shopListings.id));
		const days = await db.select().from(shopDays).where(eq(shopDays.gameId, game.id)).orderBy(asc(shopDays.day));
		const recent = await this.recentSales(game.id, game.day);
		const tickets = await db
			.select()
			.from(shopMessages)
			.where(and(eq(shopMessages.gameId, game.id), eq(shopMessages.state, 'open')))
			.orderBy(asc(shopMessages.id));
		const messages = await db
			.select()
			.from(shopMessages)
			.where(and(eq(shopMessages.gameId, game.id), sql`${shopMessages.state} is not 'open'`))
			.orderBy(desc(shopMessages.id))
			.limit(MESSAGES_SHOWN);

		const known = SUPPLIERS.filter((s) => !s.shady || contacts.includes(s.id));
		const profitOf = (d: (typeof days)[number]) => (d.state === 'seized' ? 0 : d.takings) - d.goods - d.ads;
		// It has been paid to run for long enough that people have written under it
		const ran = (of: typeof days, since: number) => of.filter((d) => d.day >= since && d.ads > 0).length >= COMMENT_DAYS;
		const held = days.filter((d) => d.state === 'held' && d.takings > 0);
		const nextPay = held.length > 0 ? Math.min(...held.map((d) => d.payDay)) : null;

		return {
			game,
			wallet: await this.wallet(game.id),
			shop: {
				name: shop.name,
				rating: shop.reviews > 0 ? shop.rating : null,
				reviews: shop.reviews,
				sold: shop.sold,
				frozen: shop.frozenUntil > game.day ? { until: shop.frozenUntil, why: shop.frozenWhy } : null,
				held: cents(held.reduce((sum, d) => sum + d.takings, 0)),
				nextPay: nextPay === null ? null : { day: nextPay, amount: cents(held.filter((d) => d.payDay === nextPay).reduce((sum, d) => sum + d.takings, 0)) },
				// What each day left, all products together
				days: Array.from({ length: Math.min(HISTORY_DAYS, shop.nextDay - shop.openedDay) }, (_, i, n = Math.min(HISTORY_DAYS, shop.nextDay - shop.openedDay)) => {
					const day = shop.nextDay - n + i;
					const of = days.filter((d) => d.day === day);
					return { day, orders: of.reduce((s, d) => s + d.orders, 0), profit: cents(of.reduce((s, d) => s + profitOf(d), 0)) };
				}),
				profit: cents(days.reduce((s, d) => s + profitOf(d), 0) - SHOP_OPEN_COST)
			},
			suppliers: known.map((s) => ({ id: s.id, name: s.name, from: s.from, pitch: s.pitch, days: s.days, veil: !!s.shady, problem: supplierProblem(s, { ...shop, contacts }) })),
			products: PRODUCTS.filter((p) => p.from.some((id) => known.some((s) => s.id === id))).map((p) => {
				const row = listings.find((l) => l.productId === p.id);
				const of = days.filter((d) => d.productId === p.id);
				const ad = row ? adOf(row) : null;
				return {
					id: p.id,
					name: p.name,
					emoji: p.emoji,
					pitch: p.pitch,
					worth: p.worth,
					trend: trendWord(game.id, p, game.day),
					copycats: copycats(recent.get(p.id) ?? 0),
					offers: known
						.filter((s) => p.from.includes(s.id))
						.map((s) => {
							const here = samples[sampleKey(p, s)];
							return {
								supplierId: s.id,
								cost: unitCost(p, s),
								sample: here === undefined ? null : here > game.day ? { day: here, word: null } : { day: here, word: qualityWord(qualityOf(game.id, p, s)) }
							};
						}),
					listing: row
						? {
								supplierId: row.supplierId,
								price: row.price,
								budget: row.budget,
								since: row.listedDay,
								ad: ad ? { audience: ad.audience, angle: ad.angle, day: ad.day, wear: wearWord(ad, game.day), comments: ran(of, ad.day) ? adComments(game.id, p, ad) : [] } : null
							}
						: null,
					// Every day it has been up that's still worth showing, and all of them together
					days: of
						.filter((d) => d.day >= game.day - DAYS_PER_WEEK)
						.map((d) => ({ day: d.day, visitors: d.visitors, orders: d.orders, cancelled: d.cancelled, returned: d.returned, ads: d.ads, profit: cents(profitOf(d)) })),
					total: of.length > 0 ? { orders: of.reduce((s, d) => s + d.orders, 0), profit: cents(of.reduce((s, d) => s + profitOf(d), 0)) } : null
				};
			}),
			tickets: tickets.map((t) => ({
				id: t.id,
				productId: t.productId,
				customer: t.customer,
				text: t.text,
				price: t.price,
				daysLeft: t.day + TICKET_DAYS - game.day,
				excuse: getTicket(t.ticketId)?.excuse ?? ''
			})),
			messages: messages.map(({ id, kind, productId, customer, day, stars, text, state, outcome }) => ({ id, kind, productId, customer, day, stars, text, state, outcome }))
		};
	}

	// ── The days ──

	/** Pay out what Middleman has held long enough by `day`. */
	private async payOut(gameId: number, day: number): Promise<number> {
		const paid = await db
			.update(shopDays)
			.set({ state: 'paid' })
			.where(and(eq(shopDays.gameId, gameId), eq(shopDays.state, 'held'), lte(shopDays.payDay, day)))
			.returning({ takings: shopDays.takings });
		return cents(paid.reduce((sum, d) => sum + d.takings, 0));
	}

	/** Settle every day that's over: payouts, orders, ads, reviews, customers, and now and then the police. */
	async catchUp(game: Game): Promise<Partial<Game> | void> {
		let shop = await this.shop(game.id);
		if (!shop) return;
		let { money, heat } = game;
		while (shop.nextDay < game.day) {
			const day: number = shop.nextDay;
			// Claim the day (compare-and-set on nextDay), so two catch-ups at once can't both settle it
			const [claimed]: Shop[] = await db
				.update(shops)
				.set({ nextDay: day + 1 })
				.where(and(eq(shops.gameId, game.id), eq(shops.nextDay, day)))
				.returning();
			if (!claimed) break;
			shop = claimed;
			money = cents(money + (await this.payOut(game.id, day)));
			({ money, heat, shop } = await this.settleDay({ ...game, money, heat }, shop, day));
		}
		money = cents(money + (await this.payOut(game.id, game.day)));
		if (money === game.money && heat === game.heat) return;
		return { money, heat };
	}

	private async settleDay(game: Game, start: Shop, day: number): Promise<{ money: number; heat: number; shop: Shop }> {
		const end = { day: day + 1, hour: 0, minute: 0 };
		let { money, heat } = game;
		let stars = { rating: start.rating, reviews: start.reviews };
		let { sold, frozenUntil, frozenWhy } = start;
		const messages: (typeof shopMessages.$inferInsert)[] = [];
		let ticketMade = false;
		let hot = 0;

		if (day >= frozenUntil) {
			const listings = await db.select().from(shopListings).where(eq(shopListings.gameId, game.id)).orderBy(asc(shopListings.id));
			const recent = await this.recentSales(game.id, day);
			// The day's stars are the ones it opened with
			const rating = stars.rating;
			for (const row of listings) {
				const product = getProduct(row.productId);
				const supplier = getSupplier(row.supplierId);
				// Put up after this day: nothing yet
				if (!product || !supplier || row.listedDay > day) continue;
				const ad = adOf(row);
				let budget = ad ? row.budget : 0;
				if (budget > money) {
					budget = 0;
					await db.update(shopListings).set({ budget: 0 }).where(eq(shopListings.id, row.id));
					await lifeService.log(game, 'business', `The ad for your ${itemName(product)} stopped: you couldn't pay for it.`, 'bad', end);
				}
				money = cents(money - budget);

				const mean = expectedDay({
					gameId: game.id,
					day,
					product,
					supplier,
					price: row.price,
					ad,
					budget,
					recentSales: recent.get(product.id) ?? 0,
					rating,
					listings: listings.length,
					followers: game.followers
				});
				const orders = rollOrders(mean.orders, chance);
				const visitors = Math.max(orders, rollOrders(mean.visitors, chance));

				// The supplier is paid before anything is posted
				const cost = unitCost(product, supplier);
				const purse = supplier.shady ? ((await this.wallet(game.id)) ?? 0) : money;
				let posted = Math.min(orders, Math.floor(purse / cost));
				const goods = cents(posted * cost);
				if (supplier.shady) {
					if (goods > 0 && !(await this.payVeil(game.id, goods))) posted = 0;
				} else money = cents(money - goods);
				const cancelled = orders - posted;

				const quality = qualityOf(game.id, product, supplier);
				const returned = rollShare(posted, returnRate(quality), chance);
				await db.insert(shopDays).values({
					gameId: game.id,
					productId: product.id,
					day,
					visitors,
					orders,
					cancelled,
					returned,
					takings: cents((posted - returned) * row.price * (1 - SHOP_FEE)),
					goods: posted > 0 ? goods : 0,
					veil: !!supplier.shady,
					ads: budget,
					payDay: day + PAYOUT_DAYS
				});
				sold += posted - returned;
				hot += posted * (supplier.shady?.heat ?? 0);

				const expected = expectedStars(row.price, product, supplier, quality);
				const given = Array.from({ length: rollShare(posted, REVIEW_CHANCE, chance) }, () => rollStars(expected, chance));
				for (const s of given) {
					stars = withReview(stars, s);
					messages.push({ gameId: game.id, kind: 'review', productId: product.id, customer: customerName(chance), day, stars: s, text: reviewText(s, product, chance) });
				}
				if (cancelled > 0) {
					// Nobody whose order was cancelled is quiet about it
					for (let i = 0; i < cancelled; i++) stars = withReview(stars, 1);
					messages.push({
						gameId: game.id,
						kind: 'review',
						productId: product.id,
						customer: customerName(chance),
						day,
						stars: 1,
						text: 'Paid. Was told it was sold out. It is a website. How can a website be sold out.'
					});
					await lifeService.log(
						game,
						'business',
						`${cancelled} ${cancelled === 1 ? 'order' : 'orders'} for your ${itemName(product)} cancelled: you couldn't pay ${supplier.name}${supplier.shady ? ' (they take VEIL)' : ''}.`,
						'bad',
						end
					);
				}
				if (!ticketMade && rollShare(posted, TICKET_CHANCE, chance) > 0) {
					ticketMade = true;
					const ticket = pickTicket(supplier, quality, chance);
					messages.push({
						gameId: game.id,
						kind: 'ticket',
						productId: product.id,
						customer: customerName(chance),
						day: day + 1,
						text: ticketText(ticket, product),
						ticketId: ticket.id,
						price: row.price,
						state: 'open'
					});
				}
			}
		}
		if (messages.length > 0) await db.insert(shopMessages).values(messages);

		// Customers who've waited long enough
		const tired = await db
			.update(shopMessages)
			.set({ state: 'angry', outcome: 'You never answered. One star.' })
			.where(and(eq(shopMessages.gameId, game.id), eq(shopMessages.state, 'open'), lte(shopMessages.day, day + 1 - TICKET_DAYS)))
			.returning({ id: shopMessages.id });
		for (let i = 0; i < tired.length; i++) stars = withReview(stars, TICKET_STARS.angry);

		// Shady parcels: a little heat each, and one day somebody opens one
		if (hot > 0) {
			heat = addHeat(heat, hot);
			if (chance() < seizeChance(hot)) {
				const lost = await db
					.update(shopDays)
					.set({ state: 'seized' })
					.where(and(eq(shopDays.gameId, game.id), eq(shopDays.state, 'held'), gt(shopDays.payDay, day)))
					.returning({ takings: shopDays.takings });
				heat = addHeat(heat, SEIZE_HEAT);
				frozenUntil = day + 1 + SEIZE_FROZEN_DAYS;
				frozenWhy = 'seized';
				const shadyIds = SHADY_SUPPLIERS.map((s) => s.id);
				await db.delete(shopListings).where(and(eq(shopListings.gameId, game.id), inArray(shopListings.supplierId, shadyIds)));
				await lifeService.log(
					game,
					'business',
					`Customs opened one of ${start.name}'s parcels. ${formatMoney(cents(lost.reduce((s, d) => s + d.takings, 0)))} of payouts is gone, the shady listings are down, and the shop is frozen for ${SEIZE_FROZEN_DAYS} days.`,
					'bad',
					end
				);
			}
		}

		// Too few stars and the page comes down, then gets another go
		if (stars.reviews >= TAKEDOWN.reviews && stars.rating < TAKEDOWN.rating) {
			if (frozenUntil < day + 1 + TAKEDOWN.days) {
				frozenUntil = day + 1 + TAKEDOWN.days;
				frozenWhy = 'stars';
			}
			await lifeService.log(game, 'business', `${SHOP_APP_NAME} took ${start.name} down for ${TAKEDOWN.days} days: ${stars.rating.toFixed(1)} stars is too few, even for them.`, 'bad', end);
			stars = { ...stars, rating: TAKEDOWN.after };
		}

		// Sunday night: the week
		if (day % DAYS_PER_WEEK === 0) {
			const week = await db
				.select()
				.from(shopDays)
				.where(and(eq(shopDays.gameId, game.id), gt(shopDays.day, day - DAYS_PER_WEEK), lte(shopDays.day, day)));
			if (week.length > 0) {
				const orders = week.reduce((s, d) => s + d.orders, 0);
				const profit = cents(week.reduce((s, d) => s + (d.state === 'seized' ? 0 : d.takings) - d.goods - d.ads, 0));
				await lifeService.log(
					game,
					'business',
					`${start.name} this week: ${orders} ${orders === 1 ? 'order' : 'orders'}, ${profit >= 0 ? `${formatMoney(profit)} made` : `${formatMoney(-profit)} lost`}.`,
					profit > 0 ? 'good' : 'bad',
					end
				);
			}
		}

		const [shop] = await db
			.update(shops)
			.set({ ...stars, sold, frozenUntil, frozenWhy })
			.where(eq(shops.gameId, game.id))
			.returning();
		return { money, heat, shop };
	}
}

export const dropshipService = new DropshipService();

export type MiddlemanView = Awaited<ReturnType<DropshipService['view']>>;

registerCatchUp('dropship', (game) => dropshipService.catchUp(game));
