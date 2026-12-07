import { db } from '../db';
import { characters, conversations, games, messages, users } from '../db/schema';
import type { Conversation } from '../db/schema';
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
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
		if (ended.length === 0) return 0;

		const userInfo = await personaService.getActiveUserInfo(userId);
		let written = 0;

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

	/** Every remembered encounter in this life, newest first — what the city page lists. */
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

		return rows.map(({ conversation: c, characterName }) => ({
			conversationId: c.id,
			characterId: c.characterId,
			characterName,
			day: c.encounterDay,
			hour: c.encounterHour,
			minute: c.encounterMinute,
			place: c.encounterLocationId ? getLocation(c.encounterLocationId).name : null,
			summary: c.summary!
		}));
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
		const [user] = await db
			.select({ percent: users.sceneRecallPercent })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		const percent = user?.percent ?? SCENE_RECALL_PERCENT_DEFAULT;
		if (percent <= 0) return [];

		const settings = await llmSettingsService.getUserSettings(userId);
		const budget = Math.floor((settings.contextWindow * percent) / 100);

		const lines: string[] = [];
		let spent = 0;
		for (const memory of await this.getMemories(gameId, characterId)) {
			if (memory.conversationId === excludeConversationId) continue;
			// Count the rendered line: the heading is part of what it costs.
			const line = `- ${memoryHeading(memory)}: ${memory.summary}`;
			const cost = estimateTokens(line);
			if (spent + cost > budget && lines.length > 0) break;
			lines.push(line);
			spent += cost;
		}
		// Oldest first reads as a timeline.
		return lines.reverse();
	}
}

export const memoryService = new MemoryService();
