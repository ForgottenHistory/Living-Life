import { randomInt } from 'node:crypto';
import { db } from '../db';
import { games, hackContracts, hackFiles, hackers, undertowOrders } from '../db/schema';
import { and, asc, eq, inArray, lt, lte } from 'drizzle-orm';
import type { Game, Hacker } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { coinCallService } from './coinCallService';
import { GameActionError } from './gameActionError';
import { dropshipService } from './dropshipService';
import { hackService, markKey, personKey } from './hackService';
import { lifeService, registerCatchUp } from './lifeService';
import { reputationService } from './reputationService';
import { underworldService } from './underworldService';
import { getLocation } from '$lib/game/city';
import { MINUTES_PER_DAY, MINUTES_PER_HOUR, addMinutes } from '$lib/game/clock';
import { TIE_LET_DOWN } from '$lib/game/coinCalls';
import { getComputer } from '$lib/game/computer';
import { absMinutes } from '$lib/game/jobs';
import { formatMoney } from '$lib/game/money';
import { NEED_MAX, spendTime } from '$lib/game/needs';
import { addHeat } from '$lib/game/underworld';
import { hackerRank, type LootKind, type SupplyId, type ToolId } from '$lib/game/hacking';
import {
	COOLER_HEAT,
	CRATE_FINDS,
	DROP_HOURS,
	DROP_PLACES,
	FOLLOWERS_BOUGHT,
	LISTINGS,
	PICKUP_MINUTES,
	PILLS_FATIGUE,
	SANDWICH_HUNGER,
	boardToday,
	demand,
	getListing,
	getWash,
	insiderTip,
	jobOffers,
	ripoffChance,
	veil,
	type JobOffer,
	type Listing
} from '$lib/game/undertow';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;
const clampNeed = (n: number) => Math.max(0, Math.min(NEED_MAX, n));
const nowOf = (game: Pick<Game, 'day' | 'hour' | 'minute'>) => absMinutes(game.day, game.hour, game.minute);

/** A parcel waiting where you're standing, for Do here. */
export interface ParcelView {
	id: number;
	name: string;
	spot: string;
}

/**
 * Undertow, the dark market ($lib/game/undertow.ts): the wallet and its
 * washes, what you buy, jobs, and parcels left around the city. Selling what
 * you've stolen is hackService's (`useFile`).
 */
class UndertowService {
	/** Why a listing can't be bought right now, or null. */
	private problem(listing: Listing, game: Game, hacker: Hacker): string | null {
		if ((JSON.parse(hacker.tools) as string[]).includes(listing.id)) return 'Installed';
		if (hacker.rep < listing.minRep) return `Sells to ${hackerRank(listing.minRep).label.toLowerCase()}s with ${listing.minRep} rep`;
		if ((getComputer(game.computerId)?.power ?? 0) < (listing.minPower ?? 0)) return 'Too heavy for your computer';
		if (listing.id === 'cooler' && game.heat <= 0) return 'Nothing to mislay';
		if (listing.id === 'record' && game.criminalRecord <= 0) return 'Your record is clean';
		if (hacker.wallet < listing.price) return 'Not enough VEIL';
		return null;
	}

	/** Everything the market shows, or null before you've picked a handle. */
	async view(game: Game) {
		const hacker = await hackService.hacker(game.id);
		if (!hacker) return null;
		const taken = await db.select().from(hackContracts).where(eq(hackContracts.gameId, game.id));
		const orders = await db
			.select()
			.from(undertowOrders)
			.where(and(eq(undertowOrders.gameId, game.id), inArray(undertowOrders.state, ['coming', 'ready'])))
			.orderBy(asc(undertowOrders.readyAt));
		return {
			listings: LISTINGS.map((l) => ({ ...l, problem: this.problem(l, game, hacker) })),
			offers: (await this.offers(game)).filter((o) => !taken.some((t) => t.offerId === o.id)),
			jobs: taken.filter((t) => t.state === 'open').map(({ id, client, target, tier, brief, reward, dueDay }) => ({ id, client, target, tier, brief, reward, dueDay })),
			demand: Object.fromEntries((['secret', 'dump', 'paper'] as const).map((kind) => [kind, demand(game.id, game.day, kind)])) as Record<LootKind, ReturnType<typeof demand>>,
			// People who'd supply your shop on Middleman, once introduced
			suppliers: await dropshipService.shadySuppliers(game, hacker),
			orders: orders.map((o) => {
				const at = addMinutes(1, 0, 0, o.readyAt);
				const drop = DROP_PLACES.find((d) => d.locationId === o.locationId);
				return {
					id: o.id,
					name: getListing(o.listingId)?.name ?? 'Wash',
					amount: o.amount,
					ready: o.state === 'ready',
					at: { day: at.day, hour: at.hour, minute: at.minute },
					place: o.locationId ? getLocation(o.locationId).name : null,
					spot: drop?.spot ?? null
				};
			}),
			coins: await coinCallService.view(game),
			board: boardToday(game.id, game.day, { handle: hacker.handle, mark: hacker.lastMark, day: hacker.lastMarkDay })
		};
	}

	/** The jobs going, without those on somebody who's on their guard until after it's due. */
	private async offers(game: Game): Promise<JobOffer[]> {
		const opens = await hackService.openDays(game.id);
		return jobOffers(game.id, game.day, await hackService.knownPeople(game)).filter((o) => (opens.get(o.markId !== null ? markKey(o.markId) : personKey(o.characterId!)) ?? 0) <= o.dueDay);
	}

	private async setWallet(gameId: number, wallet: number, set: Partial<Hacker> = {}): Promise<void> {
		await db.update(hackers).set({ ...set, wallet: cents(wallet) }).where(eq(hackers.gameId, gameId));
	}

	/** Buy something. Software and favours come at once; a parcel is left somewhere in the city. No time passes. */
	async buy(gameId: number, userId: number, listingId: string): Promise<{ outcome: string } | null> {
		const at = await hackService.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		const listing = getListing(listingId);
		if (!listing) throw new GameActionError('No such listing', 400);
		const problem = this.problem(listing, game, hacker);
		if (problem) throw new GameActionError(problem, 409);
		const wallet = hacker.wallet - listing.price;
		await coinCallService.bought(game, listing.vendor);

		if (listing.kind === 'software') {
			await this.setWallet(game.id, wallet, { tools: JSON.stringify([...(JSON.parse(hacker.tools) as ToolId[]), listing.id]) });
			return { outcome: `${listing.name} is installed.` };
		}
		if (listing.kind === 'supply') {
			const supplies = JSON.parse(hacker.supplies) as Partial<Record<SupplyId, number>>;
			const id = listing.id as SupplyId;
			await this.setWallet(game.id, wallet, { supplies: JSON.stringify({ ...supplies, [id]: (supplies[id] ?? 0) + 1 }) });
			return { outcome: `${listing.name}: you have ${(supplies[id] ?? 0) + 1}.` };
		}
		if (listing.kind === 'parcel') {
			await this.setWallet(game.id, wallet);
			const drop = DROP_PLACES[randomInt(0, DROP_PLACES.length)];
			const minutes = randomInt(DROP_HOURS.min * MINUTES_PER_HOUR, DROP_HOURS.max * MINUTES_PER_HOUR + 1);
			await db.insert(undertowOrders).values({
				gameId: game.id,
				listingId: listing.id,
				locationId: drop.locationId,
				readyAt: nowOf(game) + minutes,
				ripoff: chance() < ripoffChance(listing.rating)
			});
			return { outcome: `${listing.vendor} will leave it at ${getLocation(drop.locationId).name}. You'll hear when it's there.` };
		}

		await this.setWallet(game.id, wallet);
		switch (listing.id) {
			case 'cooler':
				await underworldService.addHeat(game, COOLER_HEAT);
				await lifeService.log(game, 'hack', 'A box of evidence about you fell behind a cabinet at Central Precinct.', 'good');
				return { outcome: 'A box fell behind a cabinet. The police have less on you than this morning.' };
			case 'record':
				await db.update(games).set({ criminalRecord: game.criminalRecord - 1, updatedAt: new Date() }).where(eq(games.id, game.id));
				await lifeService.log(game, 'hack', 'A clerk made a mistake, and one of your arrests never happened.', 'good');
				return { outcome: 'A clerk made a mistake. One of your arrests never happened.' };
			case 'followers':
				await db.update(games).set({ followers: game.followers + FOLLOWERS_BOUGHT, updatedAt: new Date() }).where(eq(games.id, game.id));
				return { outcome: `${FOLLOWERS_BOUGHT} new people love everything you do.` };
			default: {
				const tip = insiderTip(game.id, game.day, game.hour);
				await db.insert(hackFiles).values({ gameId: game.id, kind: 'tip', title: tip.title, body: tip.text, day: game.day, hour: game.hour, minute: game.minute });
				return { outcome: "It's in your Vault. Read it, then forget where it came from." };
			}
		}
	}

	/** Pay for an introduction to a supplier for your shop on Middleman. No time passes. */
	async meetSupplier(gameId: number, userId: number, supplierId: string): Promise<{ outcome: string } | null> {
		const at = await hackService.atRig(gameId, userId);
		if (!at) return null;
		return dropshipService.meet(at.game, at.hacker, supplierId);
	}

	/** Cash in as VEIL, one for one. */
	async deposit(gameId: number, userId: number, amount: number): Promise<{ outcome: string } | null> {
		const at = await hackService.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		if (!Number.isFinite(amount) || amount <= 0) throw new GameActionError('How much?', 400);
		if (game.money < amount) throw new GameActionError(`You only have ${formatMoney(game.money)}`, 409);
		await db.update(games).set({ money: cents(game.money - amount), updatedAt: new Date() }).where(eq(games.id, game.id));
		await this.setWallet(game.id, hacker.wallet + amount);
		return { outcome: `${formatMoney(amount)} is ${veil(amount)} now.` };
	}

	/** VEIL out as cash, through a wash that keeps its share. */
	async wash(gameId: number, userId: number, washId: string, amount: number): Promise<{ outcome: string } | null> {
		const at = await hackService.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		const wash = getWash(washId);
		if (!wash) throw new GameActionError('No such wash', 400);
		if (!Number.isFinite(amount) || amount <= 0) throw new GameActionError('How much?', 400);
		if (hacker.wallet < amount) throw new GameActionError(`You only have ${veil(hacker.wallet)}`, 409);
		const cash = cents(amount * (1 - wash.fee));
		await this.setWallet(game.id, hacker.wallet - amount);
		if (wash.days > 0) {
			await db.insert(undertowOrders).values({ gameId: game.id, listingId: 'wash', amount: cash, readyAt: nowOf(game) + wash.days * MINUTES_PER_DAY });
			return { outcome: `${formatMoney(cash)} will be with you in ${wash.days} days.` };
		}
		await db.update(games).set({ money: cents(game.money + cash), updatedAt: new Date() }).where(eq(games.id, game.id));
		return { outcome: `${formatMoney(cash)}, clean and a little damp.` };
	}

	/** Take a job: the target shows up in Blackout until it's done or too late. */
	async takeJob(gameId: number, userId: number, offerId: string): Promise<{ outcome: string } | null> {
		const at = await hackService.atRig(gameId, userId);
		if (!at) return null;
		const { game } = at;
		const offer = (await this.offers(game)).find((o) => o.id === offerId);
		if (!offer) throw new GameActionError('That job is gone', 404);
		const same = (await hackService.openContracts(game.id)).some((c) => (offer.markId !== null ? c.markId === offer.markId : c.characterId === offer.characterId));
		if (same) throw new GameActionError("You've a job on them already", 409);
		const { id, client, markId, characterId, target, tier, brief, file, after, reward, dueDay } = offer;
		const made = await db
			.insert(hackContracts)
			.values({ gameId: game.id, offerId: id, client, markId, characterId, target, tier, brief, file, after, reward, dueDay })
			.onConflictDoNothing()
			.returning({ id: hackContracts.id });
		if (made.length === 0) throw new GameActionError('You took that one already', 409);
		return { outcome: `${client} is counting on you. ${target} is on your list in Blackout.` };
	}

	// ── Around the city ──

	/** Parcels waiting where you are. */
	async parcelsHere(game: Game): Promise<ParcelView[]> {
		const rows = await db
			.select()
			.from(undertowOrders)
			.where(and(eq(undertowOrders.gameId, game.id), eq(undertowOrders.state, 'ready'), eq(undertowOrders.locationId, game.locationId)));
		return rows.map((o) => ({
			id: o.id,
			name: getListing(o.listingId)?.name ?? 'A parcel',
			spot: DROP_PLACES.find((d) => d.locationId === o.locationId)?.spot ?? 'out of sight'
		}));
	}

	/** Pick up a parcel where it was left, and open it there and then. */
	async pickUp(gameId: number, userId: number, orderId: number): Promise<(ActionResult & { outcome: string }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (game.encounterConversationId !== null) throw new GameActionError("You're with someone: finish talking first", 409);
		const [order] = await db
			.update(undertowOrders)
			.set({ state: 'done' })
			.where(
				and(eq(undertowOrders.id, orderId), eq(undertowOrders.gameId, game.id), eq(undertowOrders.state, 'ready'), eq(undertowOrders.locationId, game.locationId))
			)
			.returning();
		if (!order) throw new GameActionError("There's nothing here for you", 409);

		const spent = spendTime(game, PICKUP_MINUTES);
		let outcome = '';
		let set: Partial<Game> = {};
		if (order.listingId === 'pills') {
			outcome = 'You take one there and then. Everything has edges again.';
			set = { fatigue: clampNeed(spent.set.fatigue + PILLS_FATIGUE) };
		} else if (order.listingId === 'sandwich') {
			outcome = 'It is a sandwich. It is, somehow, the best sandwich you have ever had.';
			set = { hunger: clampNeed(spent.set.hunger + SANDWICH_HUNGER) };
		} else {
			const find = CRATE_FINDS[randomInt(0, CRATE_FINDS.length)];
			outcome = [find.text, find.veil ? `+${veil(find.veil)}.` : ''].filter(Boolean).join(' ');
			if (find.heat) set = { heat: addHeat(game.heat, find.heat) };
			if (find.notoriety) await reputationService.bump(game, 'notoriety', find.notoriety, 'a trophy from Undertow');
			const hacker = await hackService.hacker(game.id);
			if (hacker) {
				const supplies = JSON.parse(hacker.supplies) as Partial<Record<SupplyId, number>>;
				if (find.supply) supplies[find.supply] = (supplies[find.supply] ?? 0) + 1;
				await this.setWallet(game.id, hacker.wallet + (find.veil ?? 0), { supplies: JSON.stringify(supplies) });
			}
		}
		await lifeService.log(game, 'hack', `Picked up a parcel at ${getLocation(game.locationId).name}. ${outcome}`, 'neutral', spent.set);
		return { ...(await underworldService.finish(game, userId, spent, set)), outcome };
	}

	/** Parcels and washed cash that are due, and jobs that ran out. */
	async catchUp(game: Game): Promise<Partial<Game> | void> {
		const expired = await db
			.update(hackContracts)
			.set({ state: 'expired' })
			.where(and(eq(hackContracts.gameId, game.id), eq(hackContracts.state, 'open'), lt(hackContracts.dueDay, game.day)))
			.returning();
		for (const job of expired) {
			await coinCallService.know(game.id, job.client, TIE_LET_DOWN);
			await lifeService.log(game, 'hack', `${job.client} gave up waiting for the job on ${job.target}.`, 'bad', { day: job.dueDay + 1, hour: 0, minute: 0 });
		}

		const due = await db
			.select()
			.from(undertowOrders)
			.where(and(eq(undertowOrders.gameId, game.id), eq(undertowOrders.state, 'coming'), lte(undertowOrders.readyAt, nowOf(game))))
			.orderBy(asc(undertowOrders.readyAt));
		let cash = 0;
		for (const order of due) {
			const state = order.listingId === 'wash' ? 'done' : order.ripoff ? 'lost' : 'ready';
			const moved = await db
				.update(undertowOrders)
				.set({ state })
				.where(and(eq(undertowOrders.id, order.id), eq(undertowOrders.state, 'coming')))
				.returning({ id: undertowOrders.id });
			if (moved.length === 0) continue;
			const at = addMinutes(1, 0, 0, order.readyAt);
			const listing = getListing(order.listingId);
			if (state === 'done') {
				cash += order.amount;
				await lifeService.log(game, 'hack', `${formatMoney(order.amount)} came out of the wash.`, 'good', at);
			} else if (state === 'lost') {
				await lifeService.log(game, 'hack', `${listing?.vendor ?? 'The seller'} was supposed to leave you a parcel. The account is gone, and so is your money.`, 'bad', at);
			} else {
				const spot = DROP_PLACES.find((d) => d.locationId === order.locationId)?.spot ?? 'out of sight';
				await lifeService.log(game, 'hack', `Your parcel is at ${getLocation(order.locationId!).name}, ${spot}.`, 'good', at);
			}
		}
		return cash > 0 ? { money: cents(game.money + cash) } : undefined;
	}
}

export const undertowService = new UndertowService();

export type UndertowView = NonNullable<Awaited<ReturnType<UndertowService['view']>>>;

registerCatchUp('undertow', (game) => undertowService.catchUp(game));
