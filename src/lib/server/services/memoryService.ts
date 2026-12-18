import { db } from '../db';
import { characters, conversations, games, messages, textSummaries, users } from '../db/schema';
import type { Conversation } from '../db/schema';
import { and, desc, eq, gt, isNotNull, isNull, lte, max } from 'drizzle-orm';
import { stampLabel, withTimeLines } from './textTimeLines';
import { contentLlmService } from './contentLlmService';
import { llmSettingsService } from './llmSettingsService';
import { personaService } from './personaService';
import { getLocation } from '$lib/game/city';
import { timeLabel, weekdayLabel } from '$lib/game/clock';

/** Share of the chat context window spent on recall when the user hasn't set one. */
export const SCENE_RECALL_PERCENT_DEFAULT = 15;

/** A deliberate ~4-characters-per-token approximation (as in Tenants). */
export function estimateTokens(text: string): number {
	return Math.ceil(text.length / 4);
}

export interface Memory {
	/** Unique per memory: a text thread has one per stretch of texts. */
	key: string;
	/** An encounter, or a stretch of texts (place reads "by text"). */
	kind: 'encounter' | 'text';
	/** The encounter, or the text thread. */
	conversationId: number;
	characterId: number;
	characterName: string;
	/** Null for encounters from before the time and place were recorded. */
	day: number | null;
	hour: number | null;
	minute: number | null;
	place: string | null;
	summary: string;
}

/** "Monday (day 3), 14:20, Corner Café" — weekday reads naturally, the number gives distance. */
export function memoryHeading(m: Pick<Memory, 'day' | 'hour' | 'minute' | 'place'>): string {
	const parts: string[] = [];
	if (m.day !== null) parts.push(`${weekdayLabel(m.day)} (day ${m.day})`);
	if (m.hour !== null) parts.push(timeLabel(m.hour, m.minute ?? 0));
	if (m.place) parts.push(m.place);
	return parts.join(', ') || 'Earlier';
}

/**
 * What characters remember of earlier encounters. Ported from Tenants' scene
 * memory (summariseFinishedScenes / recallFor), without its house layer.
 *
 * An encounter is summarised once it has ended — left, ignored, or ended by
 * the clock moving — because only then can it no longer change. Summaries are
 * written by the Content LLM in the background: nothing the player does waits
 * on them, and a failed one is simply retried the next time an encounter ends.
 *
 * Memories belong to a life: recall only looks inside the same game.
 */
class MemoryService {
	/** Conversations being summarised right now, so overlapping triggers don't pay twice. */
	private inFlight = new Set<number>();
	/** Text threads being summarised right now, so a caller that needs the result can wait. */
	private threadsInFlight = new Map<number, Promise<boolean>>();

	/**
	 * Summarise every ended, unsummarised encounter in this life. Fire and forget:
	 * call it after anything that ends an encounter, without awaiting.
	 */
	summariseEnded(gameId: number, userId: number): void {
		this.summariseEndedNow(gameId, userId).catch((error) =>
			console.error(`Failed to summarise encounters for game ${gameId}:`, error)
		);
	}

	/** The awaited form, for when a caller (or a test) needs to know it's done. */
	async summariseEndedNow(gameId: number, userId: number): Promise<number> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game) return 0;

		const pending = await db
			.select()
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, gameId),
					isNull(conversations.summary),
					// Text threads have no end; not encounters
					eq(conversations.isTextThread, false)
				)
			);

		// The live one can still change; everything else has ended.
		const ended = pending.filter((c) => c.id !== game.encounterConversationId);

		// Text threads never end; what's new in them is done once you've moved on
		// to something else, which is when this runs.
		const threads = await db
			.select()
			.from(conversations)
			.where(and(eq(conversations.gameId, gameId), eq(conversations.isTextThread, true)));
		if (ended.length === 0 && threads.length === 0) return 0;

		const userInfo = await personaService.getActiveUserInfo(userId);
		let written = 0;

		for (const thread of threads) {
			if (this.threadsInFlight.has(thread.id)) continue;
			try {
				if (await this.summariseThreadOnce(thread, userId, userInfo.name)) written++;
			} catch (error) {
				// Stays unsummarised and is retried next time
				console.error(`Failed to summarise texts in thread ${thread.id}:`, error);
			}
		}

		for (const conversation of ended) {
			if (this.inFlight.has(conversation.id)) continue;
			this.inFlight.add(conversation.id);
			try {
				if (await this.summarise(conversation, userId, userInfo.name)) written++;
			} catch (error) {
				// One bad summary must not block the rest; it stays null and is retried.
				console.error(`Failed to summarise encounter ${conversation.id}:`, error);
			} finally {
				this.inFlight.delete(conversation.id);
			}
		}
		return written;
	}

	private async summarise(conversation: Conversation, userId: number, userName: string): Promise<boolean> {
		const history = await db
			.select()
			.from(messages)
			.where(eq(messages.conversationId, conversation.id))
			.orderBy(messages.createdAt, messages.id);

		// Engaged and walked off, or only their opening line: no back-and-forth,
		// nothing to remember, so don't pay to find out.
		const hasExchange =
			history.some((m) => m.role === 'user') && history.some((m) => m.role === 'assistant');
		if (!hasExchange) return false;

		const [character] = await db
			.select({ name: characters.name })
			.from(characters)
			.where(eq(characters.id, conversation.characterId))
			.limit(1);
		const characterName = character?.name ?? 'Someone';

		const transcript = history
			.map((m) => {
				// Notices (a number swap) read as they are
				if (m.role === 'system') return m.content;
				const who =
					m.role === 'user' ? userName : m.role === 'narrator' ? 'Narrator' : (m.senderName ?? characterName);
				return `${who}: ${m.content}`;
			})
			.join('\n\n');

		const summary = await contentLlmService.summariseScene({
			userId,
			place: conversation.encounterLocationId ? getLocation(conversation.encounterLocationId).name : 'the city',
			weekday: conversation.encounterDay !== null ? weekdayLabel(conversation.encounterDay) : '',
			day: conversation.encounterDay,
			time:
				conversation.encounterHour !== null
					? timeLabel(conversation.encounterHour, conversation.encounterMinute ?? 0)
					: '',
			participants: characterName,
			userName,
			transcript
		});
		if (!summary) return false;

		await db
			.update(conversations)
			.set({ summary, summarisedAt: new Date() })
			.where(eq(conversations.id, conversation.id));
		return true;
	}

	/**
	 * Remember your texts with them before you meet: their thread's new texts,
	 * summarised now (and awaited, as is a summary already being written), so
	 * an encounter recalls them. Otherwise a thread is summarised only after a
	 * clock-moving action, which Engage isn't. Throws if the summary fails.
	 */
	async summariseThread(gameId: number, characterId: number, userId: number, userName: string): Promise<void> {
		const [thread] = await db
			.select()
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					eq(conversations.isTextThread, true)
				)
			)
			.limit(1);
		if (!thread) return;
		// One already under way may not cover the newest texts: wait, then go again
		await this.threadsInFlight.get(thread.id)?.catch(() => false);
		await this.summariseThreadOnce(thread, userId, userName);
	}

	/**
	 * Summarise a thread's older texts, up to (and including) `upTo`: for
	 * compacting a thread that's too long for the prompt before you've moved on.
	 */
	async summariseThreadUpTo(thread: Conversation, userId: number, userName: string, upTo: number): Promise<boolean> {
		await this.threadsInFlight.get(thread.id)?.catch(() => false);
		return this.summariseThreadOnce(thread, userId, userName, upTo);
	}

	/** summariseNewTexts, registered as in flight while it runs. */
	private summariseThreadOnce(thread: Conversation, userId: number, userName: string, upTo?: number): Promise<boolean> {
		const run = this.summariseNewTexts(thread, userId, userName, upTo).finally(() => {
			if (this.threadsInFlight.get(thread.id) === run) this.threadsInFlight.delete(thread.id);
		});
		this.threadsInFlight.set(thread.id, run);
		return run;
	}

	/**
	 * The texts in a thread since its last summary (up to `upTo`, if given), as
	 * one more summary. Only once there's a back-and-forth: a text they haven't
	 * answered waits.
	 */
	private async summariseNewTexts(
		thread: Conversation,
		userId: number,
		userName: string,
		upTo?: number
	): Promise<boolean> {
		const [done] = await db
			.select({ last: max(textSummaries.lastMessageId) })
			.from(textSummaries)
			.where(eq(textSummaries.conversationId, thread.id));
		const fresh = await db
			.select()
			.from(messages)
			.where(
				and(
					eq(messages.conversationId, thread.id),
					gt(messages.id, done?.last ?? 0),
					upTo !== undefined ? lte(messages.id, upTo) : undefined
				)
			)
			.orderBy(messages.createdAt, messages.id);
		const hasExchange = fresh.some((m) => m.role === 'user') && fresh.some((m) => m.role === 'assistant');
		const first = fresh[0];
		if (!hasExchange || first.sentDay === null || first.sentHour === null || first.sentMinute === null) {
			return false;
		}

		const [character] = await db
			.select({ name: characters.name })
			.from(characters)
			.where(eq(characters.id, thread.characterId))
			.limit(1);
		const characterName = character?.name ?? 'Someone';
		const at = { day: first.sentDay, hour: first.sentHour, minute: first.sentMinute };

		const transcript = withTimeLines(fresh)
			.map((m) =>
				m.role === 'system'
					? m.content
					: `${m.role === 'user' ? userName : (m.senderName ?? characterName)}: ${m.content}`
			)
			.join('\n\n');

		const summary = await contentLlmService.summariseTexts({
			userId,
			when: stampLabel(at),
			participants: characterName,
			userName,
			transcript
		});
		if (!summary) return false;

		await db.insert(textSummaries).values({
			conversationId: thread.id,
			lastMessageId: fresh[fresh.length - 1].id,
			...at,
			summary
		});
		return true;
	}

	/**
	 * Everything remembered in this life, newest first — what the city page
	 * lists: encounters, and stretches of texts.
	 */
	async getMemories(gameId: number, characterId?: number): Promise<Memory[]> {
		const rows = await db
			.select({ conversation: conversations, characterName: characters.name })
			.from(conversations)
			.innerJoin(characters, eq(characters.id, conversations.characterId))
			.where(
				and(
					eq(conversations.gameId, gameId),
					isNotNull(conversations.summary),
					eq(conversations.isTextThread, false),
					characterId !== undefined ? eq(conversations.characterId, characterId) : undefined
				)
			)
			.orderBy(
				desc(conversations.encounterDay),
				desc(conversations.encounterHour),
				desc(conversations.encounterMinute),
				desc(conversations.id)
			);

		const encounters: Memory[] = rows.map(({ conversation: c, characterName }) => ({
			key: `encounter:${c.id}`,
			kind: 'encounter' as const,
			conversationId: c.id,
			characterId: c.characterId,
			characterName,
			day: c.encounterDay,
			hour: c.encounterHour,
			minute: c.encounterMinute,
			place: c.encounterLocationId ? getLocation(c.encounterLocationId).name : null,
			summary: c.summary!
		}));

		const textRows = await db
			.select({ summary: textSummaries, characterId: conversations.characterId, characterName: characters.name })
			.from(textSummaries)
			.innerJoin(conversations, eq(conversations.id, textSummaries.conversationId))
			.innerJoin(characters, eq(characters.id, conversations.characterId))
			.where(
				and(
					eq(conversations.gameId, gameId),
					characterId !== undefined ? eq(conversations.characterId, characterId) : undefined
				)
			);
		const texts: Memory[] = textRows.map(({ summary: t, characterId, characterName }) => ({
			key: `text:${t.id}`,
			kind: 'text' as const,
			conversationId: t.conversationId,
			characterId,
			characterName,
			day: t.day,
			hour: t.hour,
			minute: t.minute,
			place: 'by text',
			summary: t.summary
		}));

		// Newest first; encounters from before time was recorded go last
		const order = (m: Memory) =>
			m.day === null ? -1 : m.day * 24 * 60 + (m.hour ?? 0) * 60 + (m.minute ?? 0);
		return [...encounters, ...texts].sort((a, b) => order(b) - order(a));
	}

	/**
	 * What this character remembers of earlier encounters in this life, oldest
	 * first, as lines for the scenario's "Earlier:" block.
	 *
	 * Budgeted in tokens, not encounters: a share (`users.sceneRecallPercent`) of
	 * the chat model's context window, so a bigger model means longer memories
	 * with no retuning. Walked newest-first, so the oldest is what falls off; the
	 * most recent is always kept even if it alone is over budget. 0 turns it off.
	 * An encounter never recalls itself.
	 */
	async recallFor(gameId: number, characterId: number, userId: number, excludeConversationId?: number): Promise<string[]> {
		return (await this.recallMemoriesFor(gameId, characterId, userId, excludeConversationId)).map(
			(memory) => `- ${memoryHeading(memory)}: ${memory.summary}`
		);
	}

	/**
	 * The memories `recallFor` picks, oldest first, as memories rather than
	 * lines: a text thread places each one in its timeline.
	 */
	async recallMemoriesFor(
		gameId: number,
		characterId: number,
		userId: number,
		excludeConversationId?: number
	): Promise<Memory[]> {
		const [user] = await db
			.select({ percent: users.sceneRecallPercent })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		const percent = user?.percent ?? SCENE_RECALL_PERCENT_DEFAULT;
		if (percent <= 0) return [];

		const settings = await llmSettingsService.getUserSettings(userId);
		const budget = Math.floor((settings.contextWindow * percent) / 100);

		const picked: Memory[] = [];
		let spent = 0;
		for (const memory of await this.getMemories(gameId, characterId)) {
			if (memory.conversationId === excludeConversationId) continue;
			// Count the rendered line: the heading is part of what it costs.
			const cost = estimateTokens(`- ${memoryHeading(memory)}: ${memory.summary}`);
			if (spent + cost > budget && picked.length > 0) break;
			picked.push(memory);
			spent += cost;
		}
		// Oldest first reads as a timeline.
		return picked.reverse();
	}
}

export const memoryService = new MemoryService();
