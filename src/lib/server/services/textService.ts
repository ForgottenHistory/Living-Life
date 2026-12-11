import { db } from '../db';
import { characters, conversations, games, messages, textSummaries } from '../db/schema';
import type { Character, Contact, Conversation, Game, Message } from '../db/schema';
import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { estimateTokens, memoryService } from './memoryService';
import { personaService } from './personaService';
import { llmSettingsService } from './llmSettingsService';
import { generateChatCompletion, generateImpersonation } from '../llm';
import type { ImpersonateStyle } from '$lib/types/chat';
import { phaseAt, TEXT_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
import { buildTimeline, stampLabel, timePassedNote, type InPerson } from './textTimeLines';
import { getLocation } from '$lib/game/city';
import { spendTime } from '$lib/game/needs';
import { readPrompt } from '../prompts';

const TEXT_PROMPT_KEY = 'text_system';

/**
 * Compaction, Cupid-AI's defaults: once the thread takes COMPACT_THRESHOLD_PERCENT
 * of the room the prompt has for it, its oldest stretches are swapped for their
 * summaries until it's under COMPACT_TARGET_PERCENT, never touching the latest
 * KEEP_UNCOMPACTED texts. Unlike Cupid, nothing is deleted: it's the prompt only.
 */
const COMPACT_THRESHOLD_PERCENT = 90;
const COMPACT_TARGET_PERCENT = 70;
const KEEP_UNCOMPACTED = 30;

/** What a text costs in the transcript: its words plus the sender's name. */
const textCost = (m: Message) => estimateTokens(m.content) + 4;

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
	/**
	 * You don't text someone who's right here (your encounter, engaged or not),
	 * and you don't text anyone while you're talking to someone in person.
	 */
	private assertCanText(game: Game, character: { id: number; name: string }): void {
		if (game.encounterCharacterId === character.id) {
			throw new GameActionError(`${character.name} is right here. Talk to them in person.`, 409);
		}
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}
	}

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
		// What they remember of meeting you in person is in the thread itself,
		// where it happened (see promptHistory)
		return lines.join('\n');
	}

	/**
	 * The thread for a prompt, as one timeline: texts, TIME PASSED markers, and
	 * the encounters they remember ("[IN PERSON - …]" + summary) where they
	 * happened, within the scene-memory budget. Ends with a TIME PASSED note
	 * when your latest texts came after a gap or a meeting. `until` leaves out
	 * meetings after that moment (a reroll of an older reply).
	 */
	private async promptHistory(
		thread: TextThread,
		history: Message[],
		userId: number,
		userInfo: { name: string; description: string | null },
		scenario: string,
		until?: { day: number; hour: number; minute: number }
	): Promise<Message[]> {
		const { game, character, conversation } = thread;
		const userName = userInfo.name;
		history = await this.compact(thread, history, userId, userInfo, scenario);
		// Not this thread's own summaries: the whole thread is already here
		const memories = await memoryService.recallMemoriesFor(game.id, character.id, userId, conversation.id);
		const limit = until ? (until.day * 24 + until.hour) * 60 + until.minute : null;
		const inPerson: InPerson[] = memories
			.filter((m) => limit === null || m.day === null || (m.day * 24 + (m.hour ?? 0)) * 60 + (m.minute ?? 0) <= limit)
			.map((m) => ({ day: m.day, hour: m.hour, minute: m.minute, place: m.place, summary: m.summary }));

		const timeline = buildTimeline(history, inPerson);
		const note = timePassedNote(history, inPerson, userName);
		if (note) {
			timeline.push({ ...timeline[timeline.length - 1], id: -timeline.length - 1, role: 'system', content: note });
		}
		return timeline;
	}

	/**
	 * The thread for the prompt, compacted if it's grown too long for it
	 * (Cupid-AI's compaction, prompt only: the texts stay in the thread). The
	 * room is the context window less the reply and the rest of the prompt.
	 * Over the threshold, the oldest summarised stretches (text_summaries, the
	 * same ones encounters recall) replace their texts until it's under the
	 * target. Older texts not summarised yet are summarised first.
	 */
	private async compact(
		thread: TextThread,
		history: Message[],
		userId: number,
		userInfo: { name: string; description: string | null },
		scenario: string
	): Promise<Message[]> {
		if (history.length <= KEEP_UNCOMPACTED) return history;
		const { character, conversation } = thread;
		const settings = await llmSettingsService.getUserSettings(userId);
		let card: Record<string, unknown> = {};
		try {
			const parsed = JSON.parse(character.cardData);
			card = parsed.data ?? parsed;
		} catch {
			// The reply would fail on it anyway; count what's left
		}
		const fixed = estimateTokens(
			[
				await readPrompt(TEXT_PROMPT_KEY),
				character.description || card.description,
				card.personality,
				card.mes_example,
				userInfo.description,
				scenario
			]
				.filter((part) => typeof part === 'string')
				.join('\n')
		);
		const room = settings.contextWindow - settings.maxTokens - fixed;
		const threshold = (room * COMPACT_THRESHOLD_PERCENT) / 100;
		const target = (room * COMPACT_TARGET_PERCENT) / 100;
		let total = history.reduce((sum, m) => sum + textCost(m), 0);
		if (total < threshold) return history;

		// The latest texts are never compacted
		const keepFrom = history[history.length - KEEP_UNCOMPACTED].id;
		const summaries = () =>
			db
				.select()
				.from(textSummaries)
				.where(eq(textSummaries.conversationId, conversation.id))
				.orderBy(asc(textSummaries.lastMessageId));
		let stretches = await summaries();
		const summarisedTo = stretches.at(-1)?.lastMessageId ?? 0;
		const older = history.filter((m) => m.id > summarisedTo && m.id < keepFrom);
		if (older.length > 0) {
			try {
				await memoryService.summariseThreadUpTo(conversation, userId, userInfo.name, older[older.length - 1].id);
				stretches = await summaries();
			} catch (error) {
				// Compacts what's already summarised
				console.error(`Failed to summarise older texts in thread ${conversation.id}:`, error);
			}
		}

		let out = history;
		let from = 0;
		for (const [i, stretch] of stretches.entries()) {
			if (total < target || stretch.lastMessageId >= keepFrom) break;
			const covered = out.filter((m) => m.id > from && m.id <= stretch.lastMessageId);
			from = stretch.lastMessageId;
			if (covered.length === 0) continue;
			// Dated by its last text, so the time markers after it measure from there
			const end = covered[covered.length - 1];
			const summary: Message = {
				...end,
				id: -1_000_000 - i,
				role: 'system',
				content: `[EARLIER TEXTS, SUMMARISED - from ${stampLabel(stretch)}]\n${stretch.summary}`
			};
			const at = out.indexOf(covered[0]);
			const gone = new Set(covered.map((m) => m.id));
			out = [...out.slice(0, at), summary, ...out.slice(at).filter((m) => !gone.has(m.id))];
			total += textCost(summary) - covered.reduce((sum, m) => sum + textCost(m), 0);
		}
		return out;
	}

	/**
	 * Send a text. Takes TEXT_MINUTES (needs move, but as in encounter chat you
	 * don't pass out mid-thread), then they answer at the new time.
	 */
	async send(userId: number, characterId: number, text: string): Promise<{ messages: Message[]; game: Game } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;

		this.assertCanText(game, character);

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);

		// One row per line, as Cupid-AI stores texts: each bubble is its own
		// message, so it can be edited or deleted on its own. An empty send (the
		// Generate button) sends nothing: they text again. It still takes the
		// minute a text does.
		const lines = splitLines(text);
		if (lines.length > 0) {
			await db.insert(messages).values(
				lines.map((line) => ({
					conversationId: conversation.id,
					role: 'user' as const,
					content: line,
					senderName: userInfo.name,
					senderAvatar: userInfo.avatarData,
					sentDay: game.day,
					sentHour: game.hour,
					sentMinute: game.minute
				}))
			);
		}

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
		const history = await this.promptHistory(thread, await this.getMessages(conversation.id), userId, userInfo, scenario);

		let reply: { content: string; reasoning: string | null };
		try {
			reply = await generateChatCompletion(history, character, settings, 'text', scenario, TEXT_PROMPT_KEY);
		} catch (error) {
			// Your text stays, as in encounter chat; say why there's no answer.
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}

		const replyLines = splitLines(reply.content);
		if (replyLines.length === 0) {
			throw new GameActionError(`${character.name} couldn't answer: the reply came back empty`, 502);
		}
		await this.writeReply(thread, replyLines, updatedGame, reply.reasoning);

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
		this.assertCanText(game, character);
		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const scenario = await this.buildScenario(thread, game, userId, userInfo.name);
		const history = await this.promptHistory(thread, await this.getMessages(conversation.id), userId, userInfo, scenario);
		const content = await generateImpersonation(history, character, settings, style, scenario, '', true);
		return content.trim();
	}

	/** Their reply that ends the thread: the rows after your last text (none if yours is last). */
	private lastReply(all: Message[]): Message[] {
		let start = all.length;
		while (start > 0 && all[start - 1].role === 'assistant') start--;
		return all.slice(start);
	}

	/**
	 * Save a reply, one row per line. The first row carries the reply's
	 * versions (`swipes`: whole replies, `currentSwipe`), since a reply is
	 * several rows.
	 */
	private async writeReply(
		thread: TextThread,
		lines: string[],
		at: { day: number; hour: number; minute: number },
		reasoning: string | null,
		versions?: { swipes: string[]; current: number }
	): Promise<void> {
		const { conversation, character } = thread;
		await db.insert(messages).values(
			lines.map((line, i) => ({
				conversationId: conversation.id,
				role: 'assistant' as const,
				content: line,
				senderName: character.name,
				senderAvatar: character.thumbnailData || character.imageData,
				reasoning: i === 0 ? reasoning : null,
				swipes: i === 0 && versions ? JSON.stringify(versions.swipes) : null,
				currentSwipe: i === 0 && versions ? versions.current : 0,
				sentDay: at.day,
				sentHour: at.hour,
				sentMinute: at.minute
			}))
		);
	}

	private async replaceReply(
		thread: TextThread,
		reply: Message[],
		content: string,
		reasoning: string | null,
		versions: { swipes: string[]; current: number }
	): Promise<void> {
		const first = reply[0];
		const at =
			first.sentDay !== null && first.sentHour !== null && first.sentMinute !== null
				? { day: first.sentDay, hour: first.sentHour, minute: first.sentMinute }
				: thread.game;
		await db.delete(messages).where(inArray(messages.id, reply.map((m) => m.id)));
		await this.writeReply(thread, splitLines(content), at, reasoning, versions);
	}

	/** A reply's versions, from its first row; a reply without any is its own only version. */
	private versionsOf(reply: Message[]): { swipes: string[]; current: number } {
		const whole = reply.map((m) => m.content).join('\n');
		try {
			const swipes = reply[0].swipes ? JSON.parse(reply[0].swipes) : null;
			if (Array.isArray(swipes) && swipes.length > 0) {
				return { swipes, current: Math.min(reply[0].currentSwipe ?? 0, swipes.length - 1) };
			}
		} catch {
			// Unreadable versions: start over from what's shown
		}
		return { swipes: [whole], current: 0 };
	}

	/**
	 * Write their last reply again, as another version of it. A reroll of the
	 * same moment: written at the time it was sent, and takes no time. Only the
	 * reply that ends the thread.
	 */
	async reroll(userId: number, characterId: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		this.assertCanText(game, character);

		const all = await this.getMessages(conversation.id);
		const reply = this.lastReply(all);
		if (reply.length === 0) {
			throw new GameActionError('There is no reply of theirs to redo.', 409);
		}

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		// The time it was written, not now: you may have done things since
		const first = reply[0];
		const at =
			first.sentDay !== null && first.sentHour !== null && first.sentMinute !== null
				? { ...game, day: first.sentDay, hour: first.sentHour, minute: first.sentMinute }
				: game;
		const scenario = await this.buildScenario(thread, at, userId, userInfo.name);
		const history = await this.promptHistory(thread, all.slice(0, all.length - reply.length), userId, userInfo, scenario, at);

		let generated: { content: string; reasoning: string | null };
		try {
			generated = await generateChatCompletion(history, character, settings, 'swipe', scenario, TEXT_PROMPT_KEY);
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}
		const content = splitLines(generated.content).join('\n');
		if (!content) {
			throw new GameActionError(`${character.name} couldn't answer: the reply came back empty`, 502);
		}

		const { swipes } = this.versionsOf(reply);
		swipes.push(content);
		await this.replaceReply(thread, reply, content, generated.reasoning, { swipes, current: swipes.length - 1 });
		return { messages: await this.getMessages(conversation.id) };
	}

	/** Show another version of their last reply (`index` into its versions). Takes no time. */
	async showVersion(userId: number, characterId: number, index: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const all = await this.getMessages(thread.conversation.id);
		const reply = this.lastReply(all);
		if (reply.length === 0) {
			throw new GameActionError('There is no reply of theirs to switch.', 409);
		}
		const { swipes } = this.versionsOf(reply);
		if (!Number.isInteger(index) || index < 0 || index >= swipes.length) {
			throw new GameActionError('No such version.', 400);
		}
		await this.replaceReply(thread, reply, swipes[index], null, { swipes, current: index });
		return { messages: await this.getMessages(thread.conversation.id) };
	}

	/**
	 * After an edit or a delete: the reply that ends the thread keeps the
	 * version it shows matching its rows, so flipping back to it later shows
	 * what you left. Older replies' versions are never shown.
	 */
	private async syncVersions(conversationId: number): Promise<void> {
		const reply = this.lastReply(await this.getMessages(conversationId));
		if (reply.length === 0 || !reply[0].swipes) return;
		const { swipes, current } = this.versionsOf(reply);
		swipes[current] = reply.map((m) => m.content).join('\n');
		await db
			.update(messages)
			.set({ swipes: JSON.stringify(swipes), currentSwipe: current })
			.where(eq(messages.id, reply[0].id));
	}

	private async findInThread(thread: TextThread, messageId: number): Promise<Message> {
		const [message] = await db
			.select()
			.from(messages)
			.where(and(eq(messages.id, messageId), eq(messages.conversationId, thread.conversation.id)))
			.limit(1);
		if (!message) throw new GameActionError('That text is not in this thread.', 404);
		return message;
	}

	/** Change one text (a bubble). Takes no time. */
	async editText(userId: number, characterId: number, messageId: number, content: string): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		await this.findInThread(thread, messageId);
		await db.update(messages).set({ content }).where(eq(messages.id, messageId));
		await this.syncVersions(thread.conversation.id);
		return { messages: await this.getMessages(thread.conversation.id) };
	}

	/** Delete one text and everything after it, as in an encounter. The clock stays. */
	async deleteFrom(userId: number, characterId: number, messageId: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		await this.findInThread(thread, messageId);
		await db
			.delete(messages)
			.where(and(eq(messages.conversationId, thread.conversation.id), gte(messages.id, messageId)));
		await this.syncVersions(thread.conversation.id);
		return { messages: await this.getMessages(thread.conversation.id) };
	}
}

/** A text's lines, each its own bubble (blank lines dropped). */
function splitLines(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
}

export const textService = new TextService();
