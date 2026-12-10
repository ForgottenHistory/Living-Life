import { db } from '../db';
import { characters, conversations, games, messages } from '../db/schema';
import type { Character, Contact, Conversation, Game, Message } from '../db/schema';
import { and, eq } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { memoryService } from './memoryService';
import { personaService } from './personaService';
import { llmSettingsService } from './llmSettingsService';
import { generateChatCompletion, generateImpersonation } from '../llm';
import type { ImpersonateStyle } from '$lib/types/chat';
import { phaseAt, TEXT_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
import { stampLabel, withTimeLines } from './textTimeLines';
import { getLocation } from '$lib/game/city';
import { spendTime } from '$lib/game/needs';

const TEXT_PROMPT_KEY = 'text_system';

export interface TextThread {
	conversation: Conversation;
	game: Game;
	character: Character;
	contact: Contact;
}

/**
 * Texting the people whose numbers you have. One thread per contact per life:
 * a conversation marked `isTextThread`, so it stays out of the encounter list
 * and encounter memory. Each text you send takes TEXT_MINUTES, and the reply
 * is written at the new time on `text_system.txt` (Cupid-AI's texting rules,
 * reworded for people you met in the city).
 *
 * Not while you're in a live encounter: you're talking to someone in person.
 */
class TextService {
	/**
	 * Your thread with a contact in the active life, created the first time it's
	 * opened. Null if there's no active life or they're not in your phone.
	 */
	async open(userId: number, characterId: number): Promise<TextThread | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.userId, userId), eq(games.isActive, true)))
			.limit(1);
		if (!game) return null;
		const contact = await contactService.get(game.id, characterId);
		if (!contact) return null;
		const [character] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
		if (!character) return null;

		let [conversation] = await db
			.select()
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, game.id),
					eq(conversations.characterId, characterId),
					eq(conversations.isTextThread, true)
				)
			)
			.limit(1);
		if (!conversation) {
			[conversation] = await db
				.insert(conversations)
				// Not a library chat (gameId set), and never the active one, as with encounters
				.values({ userId, characterId, gameId: game.id, isActive: false, isTextThread: true })
				.returning();
		}
		return { conversation, game, character, contact };
	}

	async getMessages(conversationId: number): Promise<Message[]> {
		return db
			.select()
			.from(messages)
			.where(eq(messages.conversationId, conversationId))
			.orderBy(messages.createdAt, messages.id);
	}

	/** The `{{scenario}}` for a reply: how you know each other, where you are, when it is, and what they remember. */
	private async buildScenario(thread: TextThread, game: Game, userId: number, userName: string): Promise<string> {
		const { character, contact } = thread;
		const swappedAt = getLocation(contact.locationId).name;
		const lines = [
			[
				`${userName} and ${character.name} are texting.`,
				`They met in person and swapped numbers on ${stampLabel(contact)} at ${swappedAt}, in the city of ${game.cityName}.`,
				`It is now ${weekdayLabel(game.day)} ${phaseAt(game.hour).label.toLowerCase()}, ${timeLabel(game.hour, game.minute)}.`,
				`${userName} is at ${getLocation(game.locationId).name}.`,
				`Where ${character.name} is and what they're doing right now is up to ${character.name}: something that fits the time of day and who they are, and fits anything they've already said in this thread.`
			].join(' ')
		];
		// What they remember of meeting you in person. Not this thread's own
		// summaries: the whole thread is already in the prompt.
		const recall = await memoryService.recallFor(game.id, character.id, userId, thread.conversation.id);
		if (recall.length > 0) {
			lines.push('', 'Earlier, in person:', ...recall);
		}
		return lines.join('\n');
	}

	/**
	 * Send a text. Takes TEXT_MINUTES (needs move, but as in encounter chat you
	 * don't pass out mid-thread), then they answer at the new time.
	 */
	async send(userId: number, characterId: number, text: string): Promise<{ messages: Message[]; game: Game } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;

		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);

		await db.insert(messages).values({
			conversationId: conversation.id,
			role: 'user',
			content: text,
			senderName: userInfo.name,
			senderAvatar: userInfo.avatarData,
			sentDay: game.day,
			sentHour: game.hour,
			sentMinute: game.minute
		});

		const { set: next } = spendTime(game, TEXT_MINUTES);
		const [updatedGame] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				minute: next.minute,
				hunger: next.hunger,
				fatigue: next.fatigue,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();

		const scenario = await this.buildScenario(thread, updatedGame, userId, userInfo.name);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversation.id));
		const history = withTimeLines(await this.getMessages(conversation.id));

		let reply: { content: string; reasoning: string | null };
		try {
			reply = await generateChatCompletion(history, character, settings, 'text', scenario, TEXT_PROMPT_KEY);
		} catch (error) {
			// Your text stays, as in encounter chat; say why there's no answer.
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}

		await db.insert(messages).values({
			conversationId: conversation.id,
			role: 'assistant',
			content: reply.content.trim(),
			senderName: character.name,
			senderAvatar: character.thumbnailData || character.imageData,
			reasoning: reply.reasoning,
			sentDay: updatedGame.day,
			sentHour: updatedGame.hour,
			sentMinute: updatedGame.minute
		});

		return { messages: await this.getMessages(conversation.id), game: updatedGame };
	}

	/**
	 * Your next text, written for you (plain or in a tone). Fills the input for
	 * review: never sent, and takes no time.
	 */
	async impersonate(userId: number, characterId: number, style: ImpersonateStyle): Promise<string | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}
		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const scenario = await this.buildScenario(thread, game, userId, userInfo.name);
		const history = withTimeLines(await this.getMessages(conversation.id));
		const content = await generateImpersonation(history, character, settings, style, scenario, '', true);
		return content.trim();
	}

	/**
	 * Write their last reply again, as another version of it (a swipe). A reroll
	 * of the same moment: written at the time it was sent, and takes no time.
	 * Only the thread's last text, and only if it's theirs.
	 */
	async reroll(userId: number, characterId: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}

		const all = await this.getMessages(conversation.id);
		const last = all.at(-1);
		if (!last || last.role !== 'assistant') {
			throw new GameActionError('There is no reply of theirs to redo.', 409);
		}

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		// The time it was written, not now: you may have done things since
		const at =
			last.sentDay !== null && last.sentHour !== null && last.sentMinute !== null
				? { ...game, day: last.sentDay, hour: last.sentHour, minute: last.sentMinute }
				: game;
		const scenario = await this.buildScenario(thread, at, userId, userInfo.name);
		const history = withTimeLines(all.slice(0, -1));

		let reply: { content: string; reasoning: string | null };
		try {
			reply = await generateChatCompletion(history, character, settings, 'swipe', scenario, TEXT_PROMPT_KEY);
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}

		const content = reply.content.trim();
		const swipes: string[] = last.swipes ? JSON.parse(last.swipes) : [last.content];
		const reasoning: (string | null)[] = last.reasoning
			? (() => {
					try {
						const parsed = JSON.parse(last.reasoning!);
						return Array.isArray(parsed) ? parsed : swipes.map(() => null);
					} catch {
						return swipes.map(() => null);
					}
				})()
			: swipes.map(() => null);
		swipes.push(content);
		reasoning.push(reply.reasoning);
		await db
			.update(messages)
			.set({
				content,
				swipes: JSON.stringify(swipes),
				currentSwipe: swipes.length - 1,
				reasoning: JSON.stringify(reasoning)
			})
			.where(eq(messages.id, last.id));

		return { messages: await this.getMessages(conversation.id) };
	}
}

export const textService = new TextService();
