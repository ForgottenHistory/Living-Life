import { db } from '../db';
import { businessStaff, businesses, characters, games } from '../db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import type { Business, BusinessStaff, Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { MINUTES_PER_HOUR, DAYS_PER_WEEK } from '$lib/game/clock';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt, openThrough } from '$lib/game/city';
import { REALTY_LOCATION_ID } from '$lib/game/homes';
import type { SkillId } from '$lib/game/skills';
import {
	BUY_BUSINESS_HOURS,
	MANAGE_DURATIONS_HOURS,
	MANAGE_XP_PER_HOUR,
	PRICE_LEVELS,
	RAISE_ASK_CHANCE,
	RAISE_GIVEN_PERFORMANCE,
	RAISE_REFUSED_PERFORMANCE,
	RAISE_SHARE,
	REPUTATION_START,
	STAFF_DRIFT,
	STAFF_QUIT_CHANCE,
	STAFF_QUIT_PERFORMANCE,
	applicantsFor,
	businessName,
	canDealHere,
	clampReputation,
	getBusiness,
	getUpgrade,
	nextMondayAfter,
	parseOwned,
	parseUpgrades,
	saleValue,
	upgradeCost,
	weekResult,
	type Applicant,
	type BusinessDef,
	type PriceLevelId,
	type UpgradeId,
	type WeekResult
} from '$lib/game/business';

const cents = (n: number) => Math.round(n * 100) / 100;
const clampPerformance = (p: number) => Math.min(100, Math.max(0, Math.round(p)));

/** A business you own, as the city page shows it. */
export interface OwnedBusinessView {
	businessId: string;
	name: string;
	priceLevel: PriceLevelId;
	upgrades: UpgradeId[];
	reputation: number;
	managedMinutes: number;
	owed: number;
	boughtDay: number;
	saleValue: number;
	lastWeek: { day: number; revenue: number; costs: number; profit: number } | null;
	/** This week, as it would settle with things as they are now. */
	projection: WeekResult;
	staff: { id: number; characterId: number; name: string; wage: number; performance: number; sinceDay: number; raiseAsked: number | null }[];
}

export interface BusinessView {
	owned: OwnedBusinessView[];
	/** At a business you own: who's answered the job notice this week. */
	applicants: (Applicant & { name: string })[];
}

/**
 * Owning a business ($lib/game/business.ts): buying and selling (at Keystone
 * Realty or the place itself), the owner's levers (price level, upgrades,
 * staff), managing shifts, and the weekly settlement (the `business`
 * catch-up), which pays takings minus costs into your money.
 */
class BusinessService {
	private async game(gameId: number, userId: number): Promise<Game | null> {
		return gameService.getGameById(gameId, userId);
	}

	async owned(gameId: number): Promise<Business[]> {
		return db.select().from(businesses).where(eq(businesses.gameId, gameId));
	}

	private async ownedOne(gameId: number, businessId: string): Promise<Business | null> {
		const [row] = await db
			.select()
			.from(businesses)
			.where(and(eq(businesses.gameId, gameId), eq(businesses.businessId, businessId)))
			.limit(1);
		return row ?? null;
	}

	private async staffOf(gameId: number, businessId?: string): Promise<BusinessStaff[]> {
		return db
			.select()
			.from(businessStaff)
			.where(and(eq(businessStaff.gameId, gameId), businessId ? eq(businessStaff.businessId, businessId) : undefined));
	}

	private def(businessId: unknown): BusinessDef {
		const def = typeof businessId === 'string' ? getBusiness(businessId) : null;
		if (!def) throw new GameActionError('That place is not for sale', 400);
		return def;
	}

	/** You own it and you're standing in it: the row. */
	private async mineHere(game: Game, businessId: unknown): Promise<{ def: BusinessDef; row: Business }> {
		const def = this.def(businessId);
		const row = await this.ownedOne(game.id, def.id);
		if (!row) throw new GameActionError(`You don't own ${businessName(def.id)}`, 400);
		if (game.locationId !== def.id) throw new GameActionError(`You need to be at ${businessName(def.id)}`, 400);
		return { def, row };
	}

	/** Buying or selling: at the estate agent or the place itself, while it's open. */
	private assertCanDeal(game: Game, def: BusinessDef): void {
		if (!canDealHere(def, game.locationId)) {
			throw new GameActionError(`Businesses are bought and sold at ${getLocation(REALTY_LOCATION_ID).name} or at the place itself`, 400);
		}
		const here = getLocation(game.locationId);
		if (!isOpenAt(here, game.hour)) throw new GameActionError(`${here.name} is closed`, 409);
	}

	/** The paperwork for buying or selling: BUY_BUSINESS_HOURS, encounter cleared, as signing a lease. */
	private async paperwork(game: Game, userId: number, set: Partial<Game>): Promise<ActionResult> {
		const spent = spendTime(game, BUY_BUSINESS_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({ ...set, ...NO_ENCOUNTER, ...spent.set, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Buy a business outright. First settled the Monday after; this week counts from today. */
	async buy(gameId: number, userId: number, businessId: unknown): Promise<ActionResult | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const def = this.def(businessId);
		this.assertCanDeal(game, def);
		if (await this.ownedOne(game.id, def.id)) throw new GameActionError('You already own it', 400);
		if (game.money < def.price) throw new GameActionError(`It's ${formatMoney(def.price)}`, 409);

		await db.insert(businesses).values({
			gameId: game.id,
			businessId: def.id,
			boughtDay: game.day,
			pricePaid: def.price,
			reputation: REPUTATION_START,
			nextSettleDay: nextMondayAfter(game.day)
		});
		const owned = [...parseOwned(game.ownedBusinesses), def.id];
		await lifeService.log(game, 'business', `Bought ${businessName(def.id)} for ${formatMoney(def.price)}. It's yours now: hire some staff.`, 'good');
		return this.paperwork(game, userId, {
			money: cents(game.money - def.price),
			ownedBusinesses: JSON.stringify(owned)
		});
	}

	/** Sell it back: saleValue (a share of the price by reputation, some of the upgrades, less what it owes). Staff are let go. */
	async sell(gameId: number, userId: number, businessId: unknown): Promise<(ActionResult & { received: number }) | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const def = this.def(businessId);
		this.assertCanDeal(game, def);
		const row = await this.ownedOne(game.id, def.id);
		if (!row) throw new GameActionError("You don't own it", 400);

		// Settle what's due first, so the week's takings aren't lost
		const settled = await lifeService.catchUp(game, userId);
		const fresh = (await this.ownedOne(game.id, def.id)) ?? row;
		const received = saleValue(def, fresh);
		await db.delete(businessStaff).where(and(eq(businessStaff.gameId, game.id), eq(businessStaff.businessId, def.id)));
		await db.delete(businesses).where(eq(businesses.id, row.id));
		await lifeService.log(
			settled,
			'business',
			received >= 0
				? `Sold ${businessName(def.id)} for ${formatMoney(received)}.`
				: `Sold ${businessName(def.id)}, but its debts came to more than the sale: ${formatMoney(-received)} out of your pocket.`,
			received >= def.price ? 'good' : 'neutral'
		);
		const result = await this.paperwork(settled, userId, {
			money: cents(Math.max(0, settled.money + received)),
			ownedBusinesses: JSON.stringify(parseOwned(settled.ownedBusinesses).filter((id) => id !== def.id))
		});
		return { ...result, received };
	}

	/** Set the price level, at the place. No time. */
	async setPrice(gameId: number, userId: number, businessId: unknown, level: unknown) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const { def, row } = await this.mineHere(game, businessId);
		const price = PRICE_LEVELS.find((p) => p.id === level);
		if (!price) throw new GameActionError('No such price level', 400);
		await db.update(businesses).set({ priceLevel: price.id }).where(eq(businesses.id, row.id));
		await lifeService.log(game, 'business', `Prices at ${businessName(def.id)} set to ${price.label.toLowerCase()}.`);
		return { game };
	}

	/** Buy an upgrade, once each, at the place. No time. */
	async upgrade(gameId: number, userId: number, businessId: unknown, upgradeId: unknown) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const { def, row } = await this.mineHere(game, businessId);
		const upgrade = typeof upgradeId === 'string' ? getUpgrade(upgradeId) : null;
		if (!upgrade) throw new GameActionError('No such upgrade', 400);
		const have = parseUpgrades(row.upgrades);
		if (have.includes(upgrade.id)) throw new GameActionError('Already done', 400);
		const cost = upgradeCost(def, upgrade.id);
		if (game.money < cost) throw new GameActionError(`That's ${formatMoney(cost)}`, 409);
		await db
			.update(businesses)
			.set({ upgrades: JSON.stringify([...have, upgrade.id]), upgradeSpend: cents(row.upgradeSpend + cost) })
			.where(eq(businesses.id, row.id));
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money - cost), updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		await lifeService.log(updated, 'business', `${upgrade.label} at ${businessName(def.id)}: ${formatMoney(cost)}.`, 'good');
		return { game: updated };
	}

	/** Library characters not already working for you: who the job notice can reach. */
	private async candidates(game: Game, userId: number): Promise<number[]> {
		const pool = (await db.select({ id: characters.id }).from(characters).where(eq(characters.userId, userId))).map((c) => c.id);
		const taken = new Set((await this.staffOf(game.id)).map((s) => s.characterId));
		return pool.filter((id) => !taken.has(id));
	}

	/** Hire one of this week's applicants, at the place. No time; their wage and performance are the ones shown. */
	async hire(gameId: number, userId: number, businessId: unknown, characterId: unknown) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const { def } = await this.mineHere(game, businessId);
		const applicant = applicantsFor(def, game.id, game.day, await this.candidates(game, userId)).find((a) => a.characterId === characterId);
		if (!applicant) throw new GameActionError("They haven't applied", 400);
		await db.insert(businessStaff).values({
			gameId: game.id,
			businessId: def.id,
			characterId: applicant.characterId,
			wage: applicant.wage,
			performance: applicant.performance,
			sinceDay: game.day
		});
		const name = await this.nameOf(applicant.characterId);
		await lifeService.log(game, 'business', `Hired ${name} at ${businessName(def.id)} for ${formatMoney(applicant.wage)} a week.`, 'good');
		return { game };
	}

	/** Let someone go, from anywhere. No time. */
	async fire(gameId: number, userId: number, staffId: unknown) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const member = await this.staffMember(game, staffId);
		await db.delete(businessStaff).where(eq(businessStaff.id, member.id));
		await lifeService.log(game, 'business', `Let ${await this.nameOf(member.characterId)} go from ${businessName(member.businessId)}.`);
		return { game };
	}

	/** Answer a raise request, from anywhere. Yes: wage up and happier. No: less happy, maybe gone. */
	async answerRaise(gameId: number, userId: number, staffId: unknown, give: boolean) {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const member = await this.staffMember(game, staffId);
		if (member.raiseAsked === null) throw new GameActionError("They haven't asked for a raise", 400);
		const name = await this.nameOf(member.characterId);
		if (give) {
			await db
				.update(businessStaff)
				.set({ wage: cents(member.wage + member.raiseAsked), performance: clampPerformance(member.performance + RAISE_GIVEN_PERFORMANCE), raiseAsked: null })
				.where(eq(businessStaff.id, member.id));
			await lifeService.log(game, 'business', `Gave ${name} a raise of ${formatMoney(member.raiseAsked)} a week. They're chuffed.`, 'good');
		} else {
			await this.refuseRaise(game, member, name);
		}
		return { game };
	}

	private async refuseRaise(game: Game, member: BusinessStaff, name: string, ignored = false): Promise<void> {
		const performance = clampPerformance(member.performance - RAISE_REFUSED_PERFORMANCE);
		if (performance < STAFF_QUIT_PERFORMANCE && Math.random() < STAFF_QUIT_CHANCE) {
			await db.delete(businessStaff).where(eq(businessStaff.id, member.id));
			await lifeService.log(game, 'business', `${name} quit ${businessName(member.businessId)} after ${ignored ? 'you ignored' : 'you turned down'} their raise.`, 'bad');
			return;
		}
		await db.update(businessStaff).set({ performance, raiseAsked: null }).where(eq(businessStaff.id, member.id));
		await lifeService.log(game, 'business', `${name} didn't get the raise${ignored ? ' (you never answered)' : ''}, and it shows in their work.`, 'bad');
	}

	private async staffMember(game: Game, staffId: unknown): Promise<BusinessStaff> {
		const id = typeof staffId === 'number' ? staffId : NaN;
		const [member] = await db
			.select()
			.from(businessStaff)
			.where(and(eq(businessStaff.id, id), eq(businessStaff.gameId, game.id)))
			.limit(1);
		if (!member) throw new GameActionError('No such staff member', 400);
		return member;
	}

	private async nameOf(characterId: number): Promise<string> {
		const [c] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		return c?.name ?? 'Someone';
	}

	/**
	 * Work a few hours at your own place as the owner: boosts this week's
	 * takings (managedMinutes, see manageBoost) and trains the business's
	 * skill. Clock-moving like a training session; rolls the encounter
	 * ('managed:<id>'), where your staff are likely to be the one.
	 */
	async manage(gameId: number, userId: number, businessId: unknown, hours: unknown): Promise<(ActionResult & { skill: SkillId; levelUp: number | null }) | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const { def, row } = await this.mineHere(game, businessId);
		if (typeof hours !== 'number' || !(MANAGE_DURATIONS_HOURS as readonly number[]).includes(hours)) {
			throw new GameActionError(`Manage for ${MANAGE_DURATIONS_HOURS.join(', ')} hours`, 400);
		}
		const place = getLocation(def.id);
		if (!isOpenAt(place, game.hour)) throw new GameActionError(`${place.name} is closed`, 409);
		const minutes = hours * MINUTES_PER_HOUR;
		if (!openThrough(place, game.hour, game.minute, minutes)) throw new GameActionError(`${place.name} closes before then`, 409);

		const spent = spendTime(game, minutes);
		const { skills, levelUp } = await lifeService.gainSkill(game, def.skill, MANAGE_XP_PER_HOUR * hours);
		await db.update(businesses).set({ managedMinutes: row.managedMinutes + minutes }).where(eq(businesses.id, row.id));
		const [updated] = await db
			.update(games)
			.set({
				skills,
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, `managed:${def.id}`, spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, skill: def.skill, levelUp };
	}

	/** Everything the city page shows: your businesses (with this week's projection) and, where you stand in one, its applicants. */
	async view(game: Game, userId: number): Promise<BusinessView> {
		const rows = await this.owned(game.id);
		const allStaff = await this.staffOf(game.id);
		const ids = [...new Set([...allStaff.map((s) => s.characterId)])];
		const names = new Map<number, string>();
		const candidates = rows.some((r) => r.businessId === game.locationId) ? await this.candidates(game, userId) : [];
		const here = rows.find((r) => r.businessId === game.locationId);
		const applicants = here ? applicantsFor(getBusiness(here.businessId)!, game.id, game.day, candidates) : [];
		const lookup = [...ids, ...applicants.map((a) => a.characterId)];
		if (lookup.length > 0) {
			for (const c of await db.select({ id: characters.id, name: characters.name }).from(characters).where(inArray(characters.id, lookup))) {
				names.set(c.id, c.name);
			}
		}
		const owned = rows
			.map((row): OwnedBusinessView | null => {
				const def = getBusiness(row.businessId);
				if (!def) return null;
				const staff = allStaff.filter((s) => s.businessId === row.businessId);
				return {
					businessId: def.id,
					name: businessName(def.id),
					priceLevel: row.priceLevel,
					upgrades: parseUpgrades(row.upgrades),
					reputation: row.reputation,
					managedMinutes: row.managedMinutes,
					owed: row.owed,
					boughtDay: row.boughtDay,
					saleValue: saleValue(def, row),
					lastWeek:
						row.lastWeekDay !== null
							? { day: row.lastWeekDay, revenue: row.lastWeekRevenue ?? 0, costs: row.lastWeekCosts ?? 0, profit: row.lastWeekProfit ?? 0 }
							: null,
					projection: this.weekOf(def, row, staff, game, row.nextSettleDay - DAYS_PER_WEEK),
					staff: staff.map((s) => ({
						id: s.id,
						characterId: s.characterId,
						name: names.get(s.characterId) ?? 'Someone',
						wage: s.wage,
						performance: s.performance,
						sinceDay: s.sinceDay,
						raiseAsked: s.raiseAsked
					}))
				};
			})
			.filter((b): b is OwnedBusinessView => b !== null);
		return {
			owned,
			applicants: applicants.map((a) => ({ ...a, name: names.get(a.characterId) ?? 'Someone' }))
		};
	}

	private weekOf(def: BusinessDef, row: Business, staff: BusinessStaff[], game: Pick<Game, 'id' | 'skills'>, start: number): WeekResult {
		return weekResult({
			def,
			gameId: game.id,
			start,
			boughtDay: row.boughtDay,
			priceLevel: row.priceLevel,
			upgrades: parseUpgrades(row.upgrades),
			reputation: row.reputation,
			managedMinutes: row.managedMinutes,
			staff,
			skills: game.skills
		});
	}

	/**
	 * Settle one business's weeks up to today (the catch-up): takings minus
	 * goods, overheads and wages into `money`. A loss you can't cover is owed
	 * by the business (paid off first from later profits) and the staff go
	 * unpaid and walk. Reputation moves; staff drift, maybe ask for a raise
	 * (an unanswered ask from last week counts as a no). Returns the new money.
	 */
	async settle(game: Game, row: Business, money: number): Promise<number> {
		const def = getBusiness(row.businessId);
		if (!def) return money;
		let current = row;
		while (game.day >= current.nextSettleDay) {
			const start = current.nextSettleDay - DAYS_PER_WEEK;
			const at = { day: current.nextSettleDay, hour: 0, minute: 0 };
			const stamp = { ...game, ...at };
			const staff = await this.staffOf(game.id, def.id);
			const week = this.weekOf(def, current, staff, game, start);
			const name = businessName(def.id);

			let owed = current.owed;
			let profit = week.profit;
			let toDebt = 0;
			let unpaid = false;
			let after = money;
			// Profits pay off what it owes first
			if (profit > 0 && owed > 0) {
				toDebt = Math.min(owed, profit);
				owed = cents(owed - toDebt);
				profit = cents(profit - toDebt);
			}
			if (profit >= 0 || after >= -profit) {
				after = cents(after + profit);
			} else {
				owed = cents(owed - profit - after);
				after = 0;
				unpaid = true;
			}
			const costs = cents(week.goods + week.overheads + week.wages);

			// Claim the week (compare-and-set on nextSettleDay), so two catch-ups at once can't both pay
			const [next] = await db
				.update(businesses)
				.set({
					owed,
					reputation: clampReputation(current.reputation + week.reputationChange),
					managedMinutes: 0,
					nextSettleDay: current.nextSettleDay + DAYS_PER_WEEK,
					lastWeekRevenue: week.revenue,
					lastWeekCosts: costs,
					lastWeekProfit: week.profit,
					lastWeekDay: start
				})
				.where(and(eq(businesses.id, current.id), eq(businesses.nextSettleDay, current.nextSettleDay)))
				.returning();
			if (!next) break;
			money = after;

			await lifeService.log(
				stamp,
				'business',
				`${name}, last week: takings ${formatMoney(week.revenue)}, costs ${formatMoney(costs)}, ${week.profit >= 0 ? `profit ${formatMoney(week.profit)}` : `loss ${formatMoney(-week.profit)}`}.` +
					(toDebt > 0 ? ` ${formatMoney(toDebt)} of it went to the business's debts.` : '') +
					(unpaid ? ` You couldn't cover it: the business owes ${formatMoney(owed)}.` : ''),
				week.profit >= 0 ? 'good' : 'bad',
				at
			);

			// The staff: unpaid ones walk; the rest drift, ask for raises, or give up
			for (const member of staff) {
				const memberName = await this.nameOf(member.characterId);
				if (unpaid) {
					await db.delete(businessStaff).where(eq(businessStaff.id, member.id));
					await lifeService.log(stamp, 'business', `${memberName} walked out of ${name}: their wages bounced.`, 'bad', at);
					continue;
				}
				if (member.raiseAsked !== null) {
					await this.refuseRaise(stamp, member, memberName, true);
					continue;
				}
				const performance = clampPerformance(member.performance + (Math.random() * 2 - 1) * STAFF_DRIFT);
				if (performance < STAFF_QUIT_PERFORMANCE && Math.random() < STAFF_QUIT_CHANCE) {
					await db.delete(businessStaff).where(eq(businessStaff.id, member.id));
					await lifeService.log(stamp, 'business', `${memberName} quit ${name}. They'd been unhappy for a while.`, 'bad', at);
					continue;
				}
				const asks = Math.random() < RAISE_ASK_CHANCE;
				const raise = asks ? Math.max(5, Math.round((member.wage * RAISE_SHARE) / 5) * 5) : null;
				await db.update(businessStaff).set({ performance, raiseAsked: raise }).where(eq(businessStaff.id, member.id));
				if (raise !== null) {
					await lifeService.log(stamp, 'business', `${memberName} at ${name} asked you for a raise of ${formatMoney(raise)} a week.`, 'neutral', at);
				}
			}

			current = next;
		}
		return money;
	}
}

export const businessService = new BusinessService();

/**
 * Each Monday, every business you own settles the week before (see settle).
 * Idempotent: each row keeps its own nextSettleDay.
 */
registerCatchUp('business', async (game) => {
	const rows = await businessService.owned(game.id);
	const due = rows.filter((r) => game.day >= r.nextSettleDay);
	if (due.length === 0) return;
	let money = game.money;
	for (const row of due) money = await businessService.settle(game, row, money);
	if (money === game.money) return;
	return { money };
});

