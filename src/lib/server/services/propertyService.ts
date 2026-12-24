import { db } from '../db';
import { games, properties } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import type { Game, Property } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { DAYS_PER_WEEK, MINUTES_PER_HOUR } from '$lib/game/clock';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import { REALTY_LOCATION_ID } from '$lib/game/homes';
import { nextMondayAfter } from '$lib/game/business';
import {
	PROPERTY_DEAL_HOURS,
	getProperty,
	propertyIncome,
	propertySaleValue,
	type PropertyDef,
	type PropertyIncome
} from '$lib/game/properties';

const cents = (n: number) => Math.round(n * 100) / 100;

/** A property you own, as the phone and the estate agent show it. */
export interface OwnedPropertyView {
	propertyId: string;
	name: string;
	boughtDay: number;
	saleValue: number;
	/** A full week's rent, upkeep and what's left. */
	weekly: PropertyIncome;
	/** What it pays next, and the Monday it does (a first week is part of one). */
	next: PropertyIncome;
	nextDay: number;
	/** What it has paid you so far. */
	earned: number;
}

export interface PropertyView {
	owned: OwnedPropertyView[];
	/** All of them together: a full week, and the next payment. */
	weeklyNet: number;
	nextNet: number;
}

/**
 * Being a landlord ($lib/game/properties.ts): buying and selling property at
 * Keystone Realty, and the rent it pays each Monday (the `property` catch-up).
 */
class PropertyService {
	async owned(gameId: number): Promise<Property[]> {
		return db.select().from(properties).where(eq(properties.gameId, gameId));
	}

	private def(propertyId: unknown): PropertyDef {
		const def = typeof propertyId === 'string' ? getProperty(propertyId) : null;
		if (!def) throw new GameActionError('No such property', 400);
		return def;
	}

	/** Buying or selling: at the estate agent, while it's open. */
	private assertCanDeal(game: Game): void {
		const agent = getLocation(REALTY_LOCATION_ID);
		if (game.locationId !== REALTY_LOCATION_ID) throw new GameActionError(`Property is bought and sold at ${agent.name}`, 400);
		if (!isOpenAt(agent, game.hour)) throw new GameActionError(`${agent.name} is closed`, 409);
	}

	/** The paperwork for buying or selling: PROPERTY_DEAL_HOURS, encounter cleared, as signing a lease. */
	private async paperwork(game: Game, userId: number, money: number): Promise<ActionResult> {
		const spent = spendTime(game, PROPERTY_DEAL_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({ money, ...NO_ENCOUNTER, ...spent.set, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Buy a property outright. It pays from the Monday after, for the days you've had it. */
	async buy(gameId: number, userId: number, propertyId: unknown): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const def = this.def(propertyId);
		this.assertCanDeal(game);
		if ((await this.owned(game.id)).some((p) => p.propertyId === def.id)) throw new GameActionError('You already own it', 400);
		if (game.money < def.price) throw new GameActionError(`It's ${formatMoney(def.price)}`, 409);

		await db.insert(properties).values({
			gameId: game.id,
			propertyId: def.id,
			boughtDay: game.day,
			pricePaid: def.price,
			nextRentDay: nextMondayAfter(game.day)
		});
		await lifeService.log(game, 'property', `Bought the ${def.name} for ${formatMoney(def.price)}. It pays rent every Monday.`, 'good');
		return this.paperwork(game, userId, cents(game.money - def.price));
	}

	/** Sell it: the price less the agent's fee, plus this week's rent up to today. */
	async sell(gameId: number, userId: number, propertyId: unknown): Promise<(ActionResult & { received: number }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const def = this.def(propertyId);
		this.assertCanDeal(game);

		// Rent that's already due first
		const settled = await lifeService.catchUp(game, userId);
		// Deleting the row claims the sale, so two at once can't both be paid
		const [row] = await db
			.delete(properties)
			.where(and(eq(properties.gameId, game.id), eq(properties.propertyId, def.id)))
			.returning();
		if (!row) throw new GameActionError("You don't own it", 400);
		const sinceMonday = propertyIncome(def, row.boughtDay, row.nextRentDay - DAYS_PER_WEEK, settled.day).net;
		const received = cents(propertySaleValue(def) + sinceMonday);
		await lifeService.log(settled, 'property', `Sold the ${def.name} for ${formatMoney(received)}${sinceMonday > 0 ? ", this week's rent included" : ''}.`);
		return { ...(await this.paperwork(settled, userId, cents(settled.money + received))), received };
	}

	/** What you own and what it brings in, for the city page and the phone. */
	async view(game: Game): Promise<PropertyView> {
		const owned = (await this.owned(game.id))
			.map((row): OwnedPropertyView | null => {
				const def = getProperty(row.propertyId);
				if (!def) return null;
				return {
					propertyId: def.id,
					name: def.name,
					boughtDay: row.boughtDay,
					saleValue: propertySaleValue(def),
					weekly: { rent: def.weeklyRent, upkeep: def.weeklyUpkeep, net: cents(def.weeklyRent - def.weeklyUpkeep) },
					next: propertyIncome(def, row.boughtDay, row.nextRentDay - DAYS_PER_WEEK),
					nextDay: row.nextRentDay,
					earned: row.earned
				};
			})
			.filter((p): p is OwnedPropertyView => p !== null);
		return {
			owned,
			weeklyNet: cents(owned.reduce((s, p) => s + p.weekly.net, 0)),
			nextNet: cents(owned.reduce((s, p) => s + p.next.net, 0))
		};
	}

	/** Every Monday's rent that's due, less upkeep, with one feed line per Monday. Returns what came in. */
	async collect(game: Game): Promise<number> {
		const mondays = new Map<number, { rent: number; upkeep: number; net: number; names: string[] }>();
		for (const row of await this.owned(game.id)) {
			const def = getProperty(row.propertyId);
			if (!def) continue;
			let current = row;
			while (game.day >= current.nextRentDay) {
				const day = current.nextRentDay;
				const income = propertyIncome(def, current.boughtDay, day - DAYS_PER_WEEK);
				// Claim the week (compare-and-set on nextRentDay), so two catch-ups at once can't both pay
				const [next] = await db
					.update(properties)
					.set({ nextRentDay: day + DAYS_PER_WEEK, earned: cents(current.earned + income.net) })
					.where(and(eq(properties.id, current.id), eq(properties.nextRentDay, day)))
					.returning();
				if (!next) break;
				const monday = mondays.get(day) ?? { rent: 0, upkeep: 0, net: 0, names: [] };
				monday.rent += income.rent;
				monday.upkeep += income.upkeep;
				monday.net += income.net;
				monday.names.push(def.name);
				mondays.set(day, monday);
				current = next;
			}
		}
		let total = 0;
		for (const [day, monday] of [...mondays].sort(([a], [b]) => a - b)) {
			total += monday.net;
			const from = monday.names.length === 1 ? `the ${monday.names[0]}` : `${monday.names.length} properties`;
			await lifeService.log(
				game,
				'property',
				`Rent in from ${from}: ${formatMoney(cents(monday.rent))}, less ${formatMoney(cents(monday.upkeep))} upkeep. ${formatMoney(cents(monday.net))} to you.`,
				'good',
				{ day, hour: 0, minute: 0 }
			);
		}
		return cents(total);
	}
}

export const propertyService = new PropertyService();

/** Each Monday, everything you own pays its rent. Idempotent: each row keeps its own nextRentDay. */
registerCatchUp('property', async (game) => {
	const income = await propertyService.collect(game);
	if (income === 0) return;
	return { money: cents(game.money + income) };
});
