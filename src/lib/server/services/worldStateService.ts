import { readPrompt } from '../prompts';
import { callLlm } from './llmCallService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import type { ListItem, WorldStateData } from './worldInfoService';

/**
 * Writes the World panel's state: the character's mood, passing thought,
 * position, clothes and look, and your position. Ported from Tenants'
 * worldStateGenerationService (clothesGenerationService.ts), on the Content
 * LLM, with `data/prompts/world_generation.txt`.
 *
 * Only the single-character path: an encounter has one character. Unlike
 * Tenants it doesn't fall back to an invented "casual shirt" state when the
 * call fails or nothing parses; it throws, and the panel keeps what it had.
 */

/** The previous state as prompt text, so the model changes only what the scene warrants. */
function formatPreviousState(state: WorldStateData, userName: string): string {
	const blocks: string[] = [];
	for (const [entity, { attributes }] of Object.entries(state)) {
		const lines: string[] = [];
		for (const attr of attributes) {
			if (attr.type === 'text' && typeof attr.value === 'string' && attr.value.trim()) {
				lines.push(`${attr.name}: ${attr.value}`);
			} else if (attr.type === 'list' && Array.isArray(attr.value) && attr.value.length > 0) {
				lines.push(`${attr.name}:`, ...attr.value.map((item) => `  ${item.name}: ${item.description}`));
			}
		}
		if (lines.length > 0) blocks.push(`${entity === 'user' ? userName : entity}:\n${lines.join('\n')}`);
	}
	return blocks.join('\n\n');
}

/**
 * Tenants' parser. A line "Name:" with nothing after it opens that entity's
 * section (the character, or you as `user`); inside a section, "key: value" is
 * a text attribute and "key:" alone opens a list whose items are the
 * "item: description" lines under it.
 */
export function parseWorldState(content: string, entityNames: Record<string, string>): WorldStateData {
	const result: WorldStateData = {};
	const nameToEntity: Record<string, string> = {};
	for (const [key, name] of Object.entries(entityNames)) nameToEntity[name.toLowerCase()] = key;

	let entity: string | null = null;
	let list: string | null = null;
	const lists: Record<string, Record<string, ListItem[]>> = {};
	const addItem = (name: string, description: string) => {
		if (!entity || !list) return;
		((lists[entity] ??= {})[list] ??= []).push({ name, description });
	};

	for (const raw of content.split('\n')) {
		const line = raw.trim().replace(/^\*\*(.+?)\*\*/, '$1'); // models sometimes bold the headers
		if (!line) continue;

		if (line.startsWith('-')) {
			const item = line.slice(1).trim();
			const colon = item.indexOf(':');
			if (colon > 0) addItem(item.slice(0, colon).trim(), item.slice(colon + 1).trim());
			continue;
		}

		const colon = line.indexOf(':');
		if (colon <= 0) continue;
		const key = line.slice(0, colon).trim();
		const value = line.slice(colon + 1).trim();

		if (!value) {
			// "Mara:", or "Mara (character):" as some models write it
			const lower = key.toLowerCase();
			const named =
				nameToEntity[lower] ?? Object.entries(nameToEntity).find(([name]) => lower.includes(name))?.[1];
			if (named) {
				entity = named;
				list = null;
				result[entity] ??= { attributes: [] };
			} else if (entity) {
				list = key.toLowerCase();
			}
			continue;
		}

		if (!entity) continue;
		// Once a list is open everything is an item until the next header, so the
		// lists go last in the prompt's format. Indentation isn't relied on:
		// models drop it.
		if (list) addItem(key, value);
		else result[entity].attributes.push({ name: key.toLowerCase(), type: 'text', value });
	}

	for (const [key, attrs] of Object.entries(lists)) {
		for (const [name, items] of Object.entries(attrs)) {
			if (items.length === 0) continue;
			result[key].attributes = result[key].attributes.filter((a) => a.name !== name);
			result[key].attributes.push({ name, type: 'list', value: items });
		}
	}
	return result;
}

function hasContent(state: WorldStateData): boolean {
	return Object.values(state).some((e) =>
		e.attributes.some((a) => (typeof a.value === 'string' ? a.value.trim() !== '' : a.value.length > 0))
	);
}

class WorldStateService {
	async generate(params: {
		userId: number;
		characterName: string;
		characterDescription: string;
		userName: string;
		/** The encounter's scenario: place, time, and what they remember. */
		scenario: string;
		history: string;
		previousState: WorldStateData | null;
	}): Promise<WorldStateData> {
		const { characterName, userName } = params;
		const template = await readPrompt('world_generation');
		const previous = params.previousState ? formatPreviousState(params.previousState, userName) : '';

		// Every value through a function, so `$&` in a card or a message stays literal.
		const prompt = template
			.replace(/\{\{char\}\}/g, () => characterName)
			.replace(/\{\{user\}\}/g, () => userName)
			.replace(/\{\{description\}\}/g, () => params.characterDescription)
			.replace(/\{\{scenario\}\}/g, () => params.scenario || '(none)')
			.replace(/\{\{previous_state\}\}/g, () => previous || '(none yet)')
			.replace(/\{\{history\}\}/g, () => params.history || '(No conversation yet)');

		const settings = await contentLlmSettingsService.getUserSettings(params.userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'content-world',
			logCharacterName: characterName
		});

		const state = parseWorldState(result.content, { [characterName]: characterName, user: userName });
		if (!hasContent(state)) throw new Error('The reply had no state in it');
		return state;
	}
}

export const worldStateService = new WorldStateService();
