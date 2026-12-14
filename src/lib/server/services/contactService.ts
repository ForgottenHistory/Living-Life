import { db } from '../db';
import { characters, contacts, conversations, messages } from '../db/schema';
import type { Contact, Game } from '../db/schema';
import { and, asc, count, desc, eq, gt } from 'drizzle-orm';
import { getLocation } from '$lib/game/city';
import { readPrompt } from '../prompts';

/** The latest text in a thread, for the contact list. */
export interface LastText {
	content: string;
	/** You sent it */
	mine: boolean;
	day: number | null;
	hour: number | null;
	minute: number | null;
}

/** One row of the phone's contact list. */
export interface ContactListItem {
	characterId: number;
	name: string;
	image: string | null;
	/** The encounter you swapped in, null if it's gone. */
	conversationId: number | null;
	place: string;
	day: number;
	hour: number;
	minute: number;
	/** Null until you've texted. */
	lastText: LastText | null;
	/** They're your encounter right now: right here, so no texting them. */
	nearby: boolean;
	/** Their texts you haven't seen (after the thread's `lastReadMessageId`). */
	unread: number;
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
				minute: contacts.minute
			})
			.from(contacts)
			.innerJoin(characters, eq(contacts.characterId, characters.id))
			.where(eq(contacts.gameId, gameId))
			.orderBy(asc(characters.name));
		const items: { item: ContactListItem; latestId: number }[] = [];
		for (const { thumbnail, image, locationId, ...row } of rows) {
			const last = await this.latestText(gameId, row.characterId);
			items.push({
				item: {
					...row,
					image: thumbnail || image,
					place: getLocation(locationId).name,
					nearby: game.encounterCharacterId === row.characterId,
					unread: await this.unreadCount(gameId, row.characterId),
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
					eq(conversations.isTextThread, true)
				)
			)
			.orderBy(desc(messages.id))
			.limit(1);
		return last ?? null;
	}

	/** Swapped in this encounter, at the game's place and time. Does nothing if you already have them. */
	async add(game: Game, characterId: number, conversationId: number): Promise<void> {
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
