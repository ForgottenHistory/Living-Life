import { db } from '../db';
import { characters, contacts } from '../db/schema';
import type { Contact, Game } from '../db/schema';
import { and, asc, eq } from 'drizzle-orm';
import { getLocation } from '$lib/game/city';
import { readPrompt } from '../prompts';

/**
 * The tag a character's reply ends with when numbers were swapped in it
 * (`number_exchange.txt` asks for it). Loose about case and spacing; always
 * stripped before a reply is saved.
 */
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
}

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

	/** Everyone in your phone in this life, by name, as a phone lists them. */
	async list(gameId: number): Promise<ContactListItem[]> {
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
		return rows.map(({ thumbnail, image, locationId, ...row }) => ({
			...row,
			image: thumbnail || image,
			place: getLocation(locationId).name
		}));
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
