import { db } from '../db';
import { characters, datingBios } from '../db/schema';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { readPrompt } from '../prompts';
import { DATING_APP_NAME } from '$lib/game/apps';

type BioSubject = { id: number; name: string; description: string | null; cardData: string };

/** The card's description as a string, preferring the edited column. */
export function descriptionOf(character: { description: string | null; cardData: string }): string {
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
 * The bio a character has on Spark and Lens: one per character, shared by
 * every life. Without one the apps show a trimmed description.
 */
class BioService {
	/** The character, if it's this user's. */
	async subject(characterId: number, userId: number): Promise<BioSubject | null> {
		const [character] = await db
			.select({ id: characters.id, name: characters.name, description: characters.description, cardData: characters.cardData })
			.from(characters)
			.where(and(eq(characters.id, characterId), eq(characters.userId, userId)))
			.limit(1);
		return character ?? null;
	}

	/** Their written bio, or '' without one. */
	async get(characterId: number): Promise<string> {
		const [row] = await db.select({ bio: datingBios.bio }).from(datingBios).where(eq(datingBios.characterId, characterId)).limit(1);
		return row?.bio ?? '';
	}

	/** Save a bio written by the player. An empty one is removed, so it counts as missing again. */
	async set(characterId: number, text: string): Promise<string> {
		const bio = text.trim();
		if (bio) {
			await db.insert(datingBios).values({ characterId, bio }).onConflictDoUpdate({ target: datingBios.characterId, set: { bio } });
		} else {
			await db.delete(datingBios).where(eq(datingBios.characterId, characterId));
		}
		return bio;
	}

	/** Everyone in the library without a bio who has a description to write one from. */
	async missing(userId: number): Promise<number[]> {
		const rows = await db
			.select({ id: characters.id, description: characters.description, cardData: characters.cardData })
			.from(characters)
			.leftJoin(datingBios, eq(datingBios.characterId, characters.id))
			.where(and(eq(characters.userId, userId), isNull(datingBios.characterId)))
			.orderBy(asc(characters.id));
		return rows.filter((c) => descriptionOf(c).trim()).map((c) => c.id);
	}

	/** Write a bio on the Content LLM, without saving it. */
	async generate(character: BioSubject, userId: number): Promise<string> {
		const prompt = (await readPrompt('content_dating_bio'))
			.replace(/\{\{char\}\}/gi, () => character.name)
			.replace(/\{\{app\}\}/gi, () => DATING_APP_NAME)
			.replace(/\{\{description\}\}/gi, () =>
				descriptionOf(character).replace(/\{\{char\}\}/gi, () => character.name).replace(/\{\{user\}\}/gi, 'someone')
			);
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'content-dating_bio',
			logCharacterName: character.name
		});
		const bio = result.content.trim().replace(/^["']|["']$/g, '');
		if (!bio) throw new Error('The model did not return a bio');
		return bio;
	}

	/** Write and save a missing bio. One saved in the meantime (by the player) is kept. */
	async fill(character: BioSubject, userId: number): Promise<string> {
		const bio = await this.generate(character, userId);
		await db.insert(datingBios).values({ characterId: character.id, bio }).onConflictDoNothing();
		return this.get(character.id);
	}
}

export const bioService = new BioService();
