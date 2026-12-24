import { db } from '../db';
import { characters, contacts, games, houseParties } from '../db/schema';
import { and, desc, eq, gte } from 'drizzle-orm';
import type { Character, Game, HouseParty } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { NO_ENCOUNTER, CHARACTER_APPROACH_CHANCE } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { peopleService } from './peopleService';
import { MINUTES_PER_HOUR, addMinutes, minutesBetween, weekdayLabel } from '$lib/game/clock';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getHome } from '$lib/game/homes';
import { getLocation } from '$lib/game/city';
import { seasonLine } from '$lib/game/seasons';
import { holidayLine } from '$lib/game/holidays';
import {
	PARTY_AFTERGLOW_MINUTES,
	PARTY_HOURS,
	PARTY_REMEMBER_DAYS,
	PARTY_STAY_CHANCE,
	ROOMMATE_MIN_RELATIONSHIP,
	ROOMMATE_MOVE_OUT_POINTS,
	canHost,
	hasSpareRoom,
	partyCost,
	partyPoints,
	partyTime,
	roommateShare
} from '$lib/game/homeLife';
import { parseIds } from './goalsService';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface HomeLifeView {
	roommate: { characterId: number; name: string; sinceDay: number | null; share: number } | null;
	/** People in your phone close enough to ask to move in (Friend or better). */
	candidates: { characterId: number; name: string }[];
	/** Everyone in your phone, for the party guest list. */
	guests: { characterId: number; name: string; image: string | null }[];
	lastParty: { day: number; guests: number } | null;
}

/**
 * Home life: a roommate (moves in from your phone, splits the rent, often
 * home) and house parties (homes with the host or party perk).
 */
class HomeLifeService {
	private async game(gameId: number, userId: number): Promise<Game | null> {
		return gameService.getGameById(gameId, userId);
	}

	private async names(ids: number[]): Promise<Map<number, string>> {
		if (ids.length === 0) return new Map();
		const rows = await db.select({ id: characters.id, name: characters.name }).from(characters);
		return new Map(rows.filter((r) => ids.includes(r.id)).map((r) => [r.id, r.name]));
	}

	/** What the Home life panel shows. */
	async view(game: Game): Promise<HomeLifeView> {
		const people = await db
			.select({
				characterId: contacts.characterId,
				name: characters.name,
				relationship: contacts.relationship,
				thumbnail: characters.thumbnailData,
				image: characters.imageData
			})
			.from(contacts)
			.innerJoin(characters, eq(characters.id, contacts.characterId))
			.where(eq(contacts.gameId, game.id))
			.orderBy(characters.name);
		const home = getHome(game.homeId);
		let roommate: HomeLifeView['roommate'] = null;
		if (game.roommateCharacterId !== null) {
			const name = (await this.names([game.roommateCharacterId])).get(game.roommateCharacterId) ?? 'Your roommate';
			roommate = { characterId: game.roommateCharacterId, name, sinceDay: game.roommateSinceDay, share: home ? roommateShare(home.weeklyRent) : 0 };
		}
		const [last] = await db
			.select()
			.from(houseParties)
			.where(eq(houseParties.gameId, game.id))
			.orderBy(desc(houseParties.id))
			.limit(1);
		return {
			roommate,
			candidates: people
				.filter((p) => p.relationship >= ROOMMATE_MIN_RELATIONSHIP && p.characterId !== game.roommateCharacterId)
				.map(({ characterId, name }) => ({ characterId, name })),
			guests: people.map(({ characterId, name, thumbnail, image }) => ({ characterId, name, image: thumbnail || image })),
			lastParty: last ? { day: last.day, guests: parseIds(last.guests).length } : null
		};
	}

	// ── Roommate ──

	/**
	 * Ask someone in your phone to move in: at home, in a home with a spare
	 * room, someone you're friends with, nobody living with you yet. Takes no
	 * time. From then on they pay ROOMMATE_RENT_SHARE of the rent and are often in.
	 */
	async invite(gameId: number, userId: number, characterId: number): Promise<{ game: Game } | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const home = getHome(game.homeId);
		if (!home || game.locationId !== home.id) throw new GameActionError('You ask someone to move in at home', 400);
		if (!hasSpareRoom(home.id)) throw new GameActionError(`The ${home.name} has no room for a roommate`, 409);
		if (game.roommateCharacterId !== null) throw new GameActionError('Someone already lives with you', 409);
		const [contact] = await db
			.select()
			.from(contacts)
			.where(and(eq(contacts.gameId, game.id), eq(contacts.characterId, characterId)))
			.limit(1);
		if (!contact) throw new GameActionError("You don't have their number", 400);
		const name = (await this.names([characterId])).get(characterId) ?? 'They';
		if (contact.relationship < ROOMMATE_MIN_RELATIONSHIP) {
			throw new GameActionError(`${name} doesn't know you well enough to move in`, 409);
		}
		const [updated] = await db
			.update(games)
			.set({ roommateCharacterId: characterId, roommateSinceDay: game.day, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(
			updated,
			'home',
			`${name} moved into the ${home.name} with you, on the sofa bed. They'll pay ${formatMoney(roommateShare(home.weeklyRent))} of the weekly rent.`,
			'good'
		);
		return { game: updated };
	}

	/** Ask your roommate to move out, from anywhere. Takes no time; it stings a little. */
	async moveOut(gameId: number, userId: number): Promise<{ game: Game } | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		if (game.roommateCharacterId === null) throw new GameActionError('Nobody lives with you', 400);
		const characterId = game.roommateCharacterId;
		const name = (await this.names([characterId])).get(characterId) ?? 'Your roommate';
		await peopleService.addPoints(game.id, characterId, ROOMMATE_MOVE_OUT_POINTS);
		const [updated] = await db
			.update(games)
			.set({ roommateCharacterId: null, roommateSinceDay: null, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'home', `You asked ${name} to move out. They packed up their things.`, 'neutral');
		return { game: updated };
	}

	/**
	 * The `roommate` catch-up: a roommate leaves if the home goes (eviction) or
	 * you move somewhere without a spare room.
	 */
	async catchUp(game: Game): Promise<Partial<Game> | void> {
		if (game.roommateCharacterId === null || hasSpareRoom(game.homeId)) return;
		const name = (await this.names([game.roommateCharacterId])).get(game.roommateCharacterId) ?? 'Your roommate';
		await lifeService.log(
			game,
			'home',
			game.homeId ? `${name} moved out: there's no room for two in the ${getHome(game.homeId)?.name ?? 'new place'}.` : `${name} moved out when you lost the flat.`,
			'neutral'
		);
		return { roommateCharacterId: null, roommateSinceDay: null };
	}

	// ── Parties ──

	/**
	 * Throw a party at home (the host or party perk), starting in the evening
	 * or at night, for people in your phone. Drinks cost partyCost(guests);
	 * PARTY_HOURS pass through spendTime. Every guest grows closer
	 * (partyPoints), and maybe one stays behind as your encounter.
	 */
	async throwParty(gameId: number, userId: number, guestIds: number[]): Promise<(ActionResult & { stayed: string | null; cost: number }) | null> {
		const game = await this.game(gameId, userId);
		if (!game) return null;
		const home = getHome(game.homeId);
		if (!home || game.locationId !== home.id) throw new GameActionError('Parties are thrown at home', 400);
		if (!canHost(home.id)) throw new GameActionError(`The ${home.name} is too small for a party`, 409);
		if (!partyTime(game.hour)) throw new GameActionError('Parties start in the evening or at night', 409);
		const ids = [...new Set(guestIds)];
		if (ids.length === 0) throw new GameActionError('Invite someone', 400);
		const mine = await db
			.select({ characterId: contacts.characterId })
			.from(contacts)
			.where(eq(contacts.gameId, game.id));
		if (!ids.every((id) => mine.some((c) => c.characterId === id))) throw new GameActionError("You can only invite people in your phone", 400);
		const cost = partyCost(ids.length);
		if (game.money < cost) throw new GameActionError(`The drinks alone are ${formatMoney(cost)}`, 409);

		const spent = spendTime(game, PARTY_HOURS * MINUTES_PER_HOUR);
		const points = partyPoints(home.id);
		for (const id of ids) await peopleService.addPoints(game.id, id, points);
		const stayedId = spent.passedOut === null && Math.random() < PARTY_STAY_CHANCE ? ids[Math.floor(Math.random() * ids.length)] : null;
		const names = await this.names(ids);
		const [updated] = await db
			.update(games)
			.set({
				money: round2(game.money - cost),
				...(stayedId !== null
					? {
							encounterCharacterId: stayedId,
							encounterApproach: Math.random() < CHARACTER_APPROACH_CHANCE ? ('character' as const) : ('player' as const),
							encounterActivity: 'waited',
							encounterConversationId: null
						}
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		// It ended PARTY_HOURS in, whether or not you were still standing
		const end = addMinutes(game.day, game.hour, game.minute, PARTY_HOURS * MINUTES_PER_HOUR);
		await db.insert(houseParties).values({
			gameId: game.id,
			homeId: home.id,
			day: game.day,
			hour: game.hour,
			minute: game.minute,
			endDay: end.day,
			endHour: end.hour,
			endMinute: end.minute,
			guests: JSON.stringify(ids),
			cost,
			stayedCharacterId: stayedId
		});
		const list = listNames(ids.map((id) => names.get(id) ?? 'someone'));
		const stayed = stayedId !== null ? (names.get(stayedId) ?? null) : null;
		await lifeService.log(
			updated,
			'party',
			spent.passedOut !== null
				? `You threw a party at the ${home.name} for ${list}, and passed out before the end. ${formatMoney(cost)} on drinks.`
				: `You threw a party at the ${home.name}: ${list} came. ${formatMoney(cost)} on drinks.${stayed ? ` ${stayed} stayed behind after everyone else left.` : ''}`,
			'good',
			{ day: game.day, hour: game.hour, minute: game.minute }
		);
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, stayed, cost };
	}

	// ── Scenario ──

	/**
	 * Lines for the encounter and text scenarios: the season and any holiday, your roommate
	 * (they share your flat), and a party of yours they came to lately (or are
	 * still here after).
	 */
	async scenarioLines(game: Game, character: Pick<Character, 'id' | 'name'>, userName: string): Promise<string[]> {
		const lines = [[seasonLine(game.day), holidayLine(game.day)].filter(Boolean).join(' ')];
		const home = getHome(game.homeId);
		if (game.roommateCharacterId === character.id && home) {
			lines.push(
				`${character.name} is ${userName}'s roommate: they share ${userName}'s flat, the ${home.name}, and split the rent` +
					(game.roommateSinceDay !== null ? `; ${character.name} moved in on ${weekdayLabel(game.roommateSinceDay)} (day ${game.roommateSinceDay}).` : '.') +
					(game.locationId === home.id ? ` They're both at home.` : '')
			);
		}
		const parties = await db
			.select()
			.from(houseParties)
			.where(and(eq(houseParties.gameId, game.id), gte(houseParties.day, game.day - PARTY_REMEMBER_DAYS)))
			.orderBy(desc(houseParties.id));
		const party = parties.find((p) => parseIds(p.guests).includes(character.id));
		if (party) lines.push(partyLine(game, party, character.name, userName));
		return lines;
	}
}

function partyLine(game: Game, party: HouseParty, charName: string, userName: string): string {
	const place = getLocation(party.homeId).name;
	const since = minutesBetween(
		{ day: party.endDay, hour: party.endHour, minute: party.endMinute },
		{ day: game.day, hour: game.hour, minute: game.minute }
	);
	const stillHere =
		party.stayedCharacterId !== null &&
		game.encounterCharacterId === party.stayedCharacterId &&
		game.locationId === party.homeId &&
		since >= 0 &&
		since <= PARTY_AFTERGLOW_MINUTES;
	if (stillHere) {
		return `${userName} threw a party at their place, ${place}, that has just ended. The other guests have gone home; ${charName} stayed behind.`;
	}
	const when = party.day === game.day ? 'earlier today' : `on ${weekdayLabel(party.day)} (day ${party.day})`;
	return `${charName} was at a party ${userName} threw at their place, ${place}, ${when}.`;
}

/** "Mara", "Mara and Albin", "Mara, Albin and Jo". */
function listNames(names: string[]): string {
	if (names.length <= 1) return names[0] ?? 'nobody';
	return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export const homeLifeService = new HomeLifeService();

registerCatchUp('roommate', (game) => homeLifeService.catchUp(game));
