import { db } from '../db';
import { characters, contacts, conversations, datingBios, datingSwipes } from '../db/schema';
import type { Game } from '../db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { gameService } from './gameService';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { personaService } from './personaService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { readPrompt } from '../prompts';
import { seeded } from '$lib/game/news';
import { BIO_PREFETCH, DATING_APP_NAME, matchChance, trimBio } from '$lib/game/apps';

/** A card in the Spark deck. */
export interface DatingProfile {
	characterId: number;
	name: string;
	image: string | null;
	bio: string;
	/** The bio is the Content LLM's (else a trimmed description). */
	written: boolean;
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
	 * The deck: everyone in the library you haven't met, matched with, got the
	 * number of or swiped yet in this life, in a fixed per-life order. Asks
	 * the Content LLM (in the background) for the next few missing bios.
	 */
	async profiles(game: Game, userId: number): Promise<DatingProfile[]> {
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
		// Any conversation with them in this life (an encounter) is having met
		for (const row of await db.select({ id: conversations.characterId }).from(conversations).where(eq(conversations.gameId, game.id))) {
			if (row.id !== null) exclude.add(row.id);
		}
		// Who you're with right now is right here, not on an app
		if (game.encounterCharacterId !== null) exclude.add(game.encounterCharacterId);

		const pool = library.filter((c) => !exclude.has(c.id));
		const order = new Map(pool.map((c) => [c.id, seeded('spark', game.id, c.id)()]));
		pool.sort((a, b) => order.get(a.id)! - order.get(b.id)!);

		const ids = pool.map((c) => c.id);
		const bios = ids.length
			? new Map((await db.select().from(datingBios).where(inArray(datingBios.characterId, ids))).map((b) => [b.characterId, b.bio]))
			: new Map<number, string>();

		const profiles = pool.map((c) => {
			const written = bios.get(c.id);
			return {
				characterId: c.id,
				name: c.name,
				image: c.image || c.thumbnail,
				bio: written ?? trimBio(descriptionOf(c), c.name),
				written: !!written
			};
		});

		const missing = pool.filter((c) => !bios.has(c.id) && !this.biosTried.has(c.id)).slice(0, BIO_PREFETCH);
		for (const c of missing) this.writeBio(c, userId);
		return profiles;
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
	 * Like or pass on a profile. Takes no time. A like matches at
	 * `matchChance(game)`: they go into your phone, with a notice in the
	 * thread and a Lately line.
	 */
	async swipe(gameId: number, userId: number, characterId: number, like: boolean) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (!Number.isInteger(characterId)) throw new GameActionError('Pick a profile', 400);
		const deck = await this.profiles(game, userId);
		const profile = deck.find((p) => p.characterId === characterId);
		if (!profile) throw new GameActionError("That profile isn't in your deck", 409);

		const matched = like && Math.random() < matchChance(game);
		const inserted = await db
			.insert(datingSwipes)
			.values({ gameId, characterId, liked: like, matched, day: game.day, hour: game.hour, minute: game.minute })
			.onConflictDoNothing()
			.returning({ id: datingSwipes.id });
		// A double click: the first swipe stands
		if (inserted.length === 0) throw new GameActionError('Already swiped', 409);

		if (matched) {
			await contactService.addMatch(game, characterId);
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			await textService.notice(userId, characterId, `[${userName} and ${profile.name} matched on ${DATING_APP_NAME}]`);
			await lifeService.log(game, 'dating', `You matched with ${profile.name} on ${DATING_APP_NAME}. Say hi.`, 'good');
		}
		return { matched, name: profile.name };
	}
}

export const datingService = new DatingService();
