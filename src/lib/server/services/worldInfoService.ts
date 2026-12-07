import { db } from '../db';
import { conversations } from '../db/schema';
import { eq } from 'drizzle-orm';

/**
 * The World panel's state for one conversation, stored as JSON in
 * `conversations.worldInfo`. Ported from Tenants' worldInfoService, without its
 * migrations from older formats (nothing here was ever stored in them).
 *
 * Entities are keyed by name: the character's name, and `user` for you.
 */

/** One entry of a list attribute (a piece of clothing, a body feature). */
export interface ListItem {
	name: string;
	description: string;
}

export interface WorldAttribute {
	name: string;
	type: 'text' | 'list';
	value: string | ListItem[];
}

export interface EntityState {
	attributes: WorldAttribute[];
}

export interface WorldStateData {
	[entity: string]: EntityState;
}

interface WorldInfo {
	worldState?: WorldStateData;
}

function formatAttribute(attr: WorldAttribute): string {
	if (attr.type === 'text' && typeof attr.value === 'string' && attr.value.trim()) {
		return `${attr.name}: ${attr.value}`;
	}
	if (attr.type === 'list' && Array.isArray(attr.value) && attr.value.length > 0) {
		return `${attr.name}:\n${attr.value.map((item) => `  ${item.name}: ${item.description}`).join('\n')}`;
	}
	return '';
}

class WorldInfoService {
	async getWorldState(conversationId: number): Promise<WorldStateData | null> {
		const [conversation] = await db
			.select({ worldInfo: conversations.worldInfo })
			.from(conversations)
			.where(eq(conversations.id, conversationId))
			.limit(1);
		if (!conversation?.worldInfo) return null;
		try {
			const parsed: WorldInfo = JSON.parse(conversation.worldInfo);
			return parsed.worldState ?? null;
		} catch {
			return null;
		}
	}

	async updateWorldState(conversationId: number, worldState: WorldStateData): Promise<void> {
		const worldInfo: WorldInfo = { worldState };
		await db
			.update(conversations)
			.set({ worldInfo: JSON.stringify(worldInfo) })
			.where(eq(conversations.id, conversationId));
	}

	/**
	 * The state as prompt text, one block per entity, for `{{world}}`. `user` is
	 * labelled with your name. Empty when there is no state yet.
	 */
	formatForPrompt(worldState: WorldStateData | null, userName: string): string {
		if (!worldState) return '';
		const blocks: string[] = [];
		for (const [entity, state] of Object.entries(worldState)) {
			const lines = state.attributes.map(formatAttribute).filter(Boolean);
			if (lines.length > 0) blocks.push(`${entity === 'user' ? userName : entity}:\n${lines.join('\n')}`);
		}
		return blocks.join('\n\n');
	}
}

export const worldInfoService = new WorldInfoService();
