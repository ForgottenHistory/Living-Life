import { db } from '../db';
import { blockedContacts, characters, contacts, conversations, favours, messages } from '../db/schema';
import type { Contact, Game } from '../db/schema';
import { and, asc, count, desc, eq, gt, ne } from 'drizzle-orm';
import { getLocation, isKnownLocation } from '$lib/game/city';
import { meetupOf, meetupProblem, type Meetup } from '$lib/game/meetups';
import { readPrompt } from '../prompts';
import { APP_LOCATION_ID, LENS_LOCATION_ID, isAppMatch, isLensContact, metLabel, metPlaceLabel } from '$lib/game/apps';
import { GameActionError } from './gameActionError';
import { WRONG_NUMBER_LOCATION_ID, isWrongNumberContact } from '$lib/game/unknownNumbers';
import { WEB_LOCATION_ID, isWebContact } from '$lib/game/web';

/** The latest text in a thread, for the contact list. */
export interface LastText {
	content: string;
	/** You sent it */
	mine: boolean;
	day: number | null;
	hour: number | null;
	minute: number | null;
}

/** Someone you've blocked, for the Messages app's Blocked list. */
export interface BlockedListItem {
	characterId: number;
	name: string;
	image: string | null;
}

/** One row of the phone's contact list. */
export interface ContactListItem {
	characterId: number;
	name: string;
	image: string | null;
	/** The encounter you swapped in, null if it's gone. */
	conversationId: number | null;
	/** Where you got their number, or the dating app's name (`fromApp`). */
	place: string;
	/** You matched on Spark or got talking on Lens instead of meeting. */
	fromApp: boolean;
	/** How you came to have their number: "Met at Corner Café", "Matched on Spark", "Met on Lens". */
	met: string;
	day: number;
	hour: number;
	minute: number;
	/** Null until you've texted. */
	lastText: LastText | null;
	/** They're your encounter right now: right here, so no texting them. */
	nearby: boolean;
	/** Their texts you haven't seen (after the thread's `lastReadMessageId`). */
	unread: number;
	/** The meetup planned with them, as stored (may be over: check `meetupOver`). */
	meetup: Meetup | null;
	/** How close you are: points (people.ts relationshipLevel). */
	relationship: number;
}

/**
 * The tag a character's reply ends with when numbers were swapped in it
 * (`number_exchange.txt` asks for it). Loose about case and spacing; always
 * stripped before a reply is saved.
 */
const NUMBER_TAG = /\[\s*numbers?\s+exchanged\s*\]/gi;

/**
 * Numbers you've swapped with people in this life: who's in your phone.
 *
 * Swapping is the character's call, made by the chat model in character: while
 * you don't have their number, each reply is told how (`number_exchange.txt`)
 * and to end with NUMBER_TAG if it gives you theirs or takes yours. No separate
 * decision call, since it's rare and the reply already knows what happened.
 */
class ContactService {
	async get(gameId: number, characterId: number): Promise<Contact | null> {
		const [contact] = await db
			.select()
			.from(contacts)
			.where(and(eq(contacts.gameId, gameId), eq(contacts.characterId, characterId)))
			.limit(1);
		return contact ?? null;
	}

	/**
	 * Everyone in your phone in this life, as a messaging app lists them: the
	 * latest texts first, then those you haven't texted, by name.
	 */
	async list(game: Pick<Game, 'id' | 'encounterCharacterId'>): Promise<ContactListItem[]> {
		const gameId = game.id;
		const rows = await db
			.select({
				characterId: contacts.characterId,
				name: characters.name,
				thumbnail: characters.thumbnailData,
				image: characters.imageData,
				conversationId: contacts.conversationId,
				locationId: contacts.locationId,
				day: contacts.day,
				hour: contacts.hour,
				minute: contacts.minute,
				meetupLocationId: contacts.meetupLocationId,
				meetupDay: contacts.meetupDay,
				meetupHour: contacts.meetupHour,
				relationship: contacts.relationship
			})
			.from(contacts)
			.innerJoin(characters, eq(contacts.characterId, characters.id))
			.where(eq(contacts.gameId, gameId))
			.orderBy(asc(characters.name));
		const items: { item: ContactListItem; latestId: number }[] = [];
		for (const { thumbnail, image, locationId, meetupLocationId, meetupDay, meetupHour, ...row } of rows) {
			const last = await this.latestText(gameId, row.characterId);
			items.push({
				item: {
					...row,
					image: thumbnail || image,
					place: metPlaceLabel(locationId),
					fromApp: isAppMatch(locationId) || isLensContact(locationId) || isWrongNumberContact(locationId) || isWebContact(locationId),
					met: metLabel(locationId),
					nearby: game.encounterCharacterId === row.characterId,
					unread: await this.unreadCount(gameId, row.characterId),
					meetup: meetupOf({ meetupLocationId, meetupDay, meetupHour }),
					lastText: last && {
						content: last.content,
						mine: last.role === 'user',
						day: last.sentDay,
						hour: last.sentHour,
						minute: last.sentMinute
					}
				},
				latestId: last?.id ?? -1
			});
		}
		// Newest text first (message ids only grow); the untexted keep name order
		return items.sort((a, b) => b.latestId - a.latestId).map(({ item }) => item);
	}

	/** Their texts in your thread with them that came after the last one you saw. */
	private async unreadCount(gameId: number, characterId: number): Promise<number> {
		const [row] = await db
			.select({ n: count() })
			.from(messages)
			.innerJoin(conversations, eq(conversations.id, messages.conversationId))
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					eq(conversations.isTextThread, true),
					eq(messages.role, 'assistant'),
					gt(messages.id, conversations.lastReadMessageId)
				)
			);
		return row?.n ?? 0;
	}

	/** The newest message in your thread with them, if you've texted. */
	private async latestText(gameId: number, characterId: number) {
		const [last] = await db
			.select({
				id: messages.id,
				role: messages.role,
				content: messages.content,
				sentDay: messages.sentDay,
				sentHour: messages.sentHour,
				sentMinute: messages.sentMinute
			})
			.from(messages)
			.innerJoin(conversations, eq(conversations.id, messages.conversationId))
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					eq(conversations.isTextThread, true),
					// Notices (a planned meetup) aren't texts
					ne(messages.role, 'system')
				)
			)
			.orderBy(desc(messages.id))
			.limit(1);
		return last ?? null;
	}

	/** Swapped in this encounter, at the game's place and time. Does nothing if you already have them. */
	async add(game: Game, characterId: number, conversationId: number): Promise<void> {
		if (await this.isBlocked(game.id, characterId)) return;
		await db
			.insert(contacts)
			.values({
				gameId: game.id,
				characterId,
				conversationId,
				locationId: game.locationId,
				day: game.day,
				hour: game.hour,
				minute: game.minute
			})
			.onConflictDoNothing();
	}

	/**
	 * Matched on the dating app (datingService), got talking on Lens
	 * (socialService, `via` LENS_LOCATION_ID), after they texted the wrong
	 * number (unknownNumberService, WRONG_NUMBER_LOCATION_ID), or posted about
	 * you on Missed Connections (webService, WEB_LOCATION_ID): in your phone
	 * without an encounter, stamped at the game's time (or `at`).
	 */
	async addMatch(
		game: Game,
		characterId: number,
		via: typeof APP_LOCATION_ID | typeof LENS_LOCATION_ID | typeof WRONG_NUMBER_LOCATION_ID | typeof WEB_LOCATION_ID = APP_LOCATION_ID,
		at: { day: number; hour: number; minute: number } = game
	): Promise<void> {
		if (await this.isBlocked(game.id, characterId)) return;
		await db
			.insert(contacts)
			.values({
				gameId: game.id,
				characterId,
				conversationId: null,
				locationId: via,
				day: at.day,
				hour: at.hour,
				minute: at.minute
			})
			.onConflictDoNothing();
	}

	/**
	 * Take them out of your phone. No time. Their thread is kept, out of
	 * sight, so it carries on if you swap numbers again; how close you were
	 * goes with the contact, and so does any meetup planned with them. A
	 * favour they've asked and you haven't answered lapses as ignored. Not
	 * your roommate: they live with you, so ask them to move out first.
	 */
	async remove(game: Game, characterId: number): Promise<void> {
		const contact = await this.get(game.id, characterId);
		if (!contact) throw new GameActionError("They're not in your phone", 404);
		if (game.roommateCharacterId === characterId) {
			throw new GameActionError('They live with you: ask them to move out first', 409);
		}
		await db.delete(contacts).where(eq(contacts.id, contact.id));
		await db
			.update(favours)
			.set({ state: 'ignored' })
			.where(and(eq(favours.gameId, game.id), eq(favours.characterId, characterId), eq(favours.state, 'asked')));
	}

	/**
	 * Remove them (as `remove`) and keep them from swapping numbers with you
	 * again, in person or on an app, until you unblock them. Works on someone
	 * who isn't in your phone too. No time.
	 */
	async block(game: Game, characterId: number): Promise<void> {
		if (await this.get(game.id, characterId)) await this.remove(game, characterId);
		await db
			.insert(blockedContacts)
			.values({ gameId: game.id, characterId, day: game.day, hour: game.hour, minute: game.minute })
			.onConflictDoNothing();
	}

	/** They can swap numbers with you again. They don't come back into your phone by themselves. */
	async unblock(game: Game, characterId: number): Promise<void> {
		await db
			.delete(blockedContacts)
			.where(and(eq(blockedContacts.gameId, game.id), eq(blockedContacts.characterId, characterId)));
	}

	async isBlocked(gameId: number, characterId: number): Promise<boolean> {
		const [row] = await db
			.select({ id: blockedContacts.id })
			.from(blockedContacts)
			.where(and(eq(blockedContacts.gameId, gameId), eq(blockedContacts.characterId, characterId)))
			.limit(1);
		return !!row;
	}

	/** Everyone you've blocked in this life, by name. */
	async blocked(gameId: number): Promise<BlockedListItem[]> {
		const rows = await db
			.select({ characterId: blockedContacts.characterId, name: characters.name, thumbnail: characters.thumbnailData, image: characters.imageData })
			.from(blockedContacts)
			.innerJoin(characters, eq(blockedContacts.characterId, characters.id))
			.where(eq(blockedContacts.gameId, gameId))
			.orderBy(asc(characters.name));
		return rows.map(({ thumbnail, image, ...row }) => ({ ...row, image: thumbnail || image }));
	}

	/**
	 * Record a meetup you've agreed by text: they'll be at `locationId` from
	 * `day`/`hour` for MEETUP_WAIT_HOURS. Replaces any plan with them. Like
	 * going somewhere together, the character doesn't get a say: you agreed in
	 * the thread. Takes no time.
	 */
	async planMeetup(game: Game, characterId: number, locationId: string, day: number, hour: number): Promise<Contact> {
		const contact = await this.get(game.id, characterId);
		if (!contact) throw new GameActionError("You don't have their number", 404);
		if (!isKnownLocation(locationId)) throw new GameActionError('No such place', 400);
		if (!Number.isInteger(day) || !Number.isInteger(hour) || hour < 0 || hour > 23) {
			throw new GameActionError('Pick a day and an hour', 400);
		}
		const place = getLocation(locationId);
		// Someone's own place is only for meeting them
		if (place.ownerCharacterId !== undefined && place.ownerCharacterId !== characterId) {
			throw new GameActionError(`You can't meet them at ${place.name}`, 400);
		}
		const problem = meetupProblem(place, day, hour, game);
		if (problem) throw new GameActionError(problem, 409);
		const [updated] = await db
			.update(contacts)
			.set({ meetupLocationId: locationId, meetupDay: day, meetupHour: hour })
			.where(eq(contacts.id, contact.id))
			.returning();
		return updated;
	}

	/** Call off the meetup with them, if there is one. */
	async cancelMeetup(game: Game, characterId: number): Promise<Contact> {
		const contact = await this.get(game.id, characterId);
		if (!contact) throw new GameActionError("You don't have their number", 404);
		const [updated] = await db
			.update(contacts)
			.set({ meetupLocationId: null, meetupDay: null, meetupHour: null })
			.where(eq(contacts.id, contact.id))
			.returning();
		return updated;
	}

	/**
	 * Clear the plan with them if it's still `meetup`: true if this call cleared
	 * it. Two callers can't both act on the same missed meetup.
	 */
	async clearMeetupIf(gameId: number, characterId: number, meetup: Meetup): Promise<boolean> {
		const cleared = await db
			.update(contacts)
			.set({ meetupLocationId: null, meetupDay: null, meetupHour: null })
			.where(
				and(
					eq(contacts.gameId, gameId),
					eq(contacts.characterId, characterId),
					eq(contacts.meetupLocationId, meetup.locationId),
					eq(contacts.meetupDay, meetup.day),
					eq(contacts.meetupHour, meetup.hour)
				)
			)
			.returning({ id: contacts.id });
		return cleared.length > 0;
	}

	/** The rule for a reply while you don't have their number, names filled in. */
	async rule(characterName: string, userName: string): Promise<string> {
		return (await readPrompt('number_exchange'))
			.trim()
			.replaceAll('{{char}}', () => characterName)
			.replaceAll('{{user}}', () => userName);
	}

	/** A reply without the tag, and whether it had one. */
	takeTag(content: string): { content: string; swapped: boolean } {
		const swapped = NUMBER_TAG.test(content);
		NUMBER_TAG.lastIndex = 0;
		return { content: swapped ? content.replace(NUMBER_TAG, '').trim() : content, swapped };
	}
}

export const contactService = new ContactService();
