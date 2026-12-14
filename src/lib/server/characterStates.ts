import { readPrompt } from './prompts';

/** A special state a texting character can be in (Cupid-AI's characterStates.txt). */
export interface CharacterState {
	id: string;
	name: string;
	description: string;
}

/**
 * The states the phone's decision engine picks from: `character_states.txt`,
 * one `id | Name | description for the LLM` per line, `#` for comments. A
 * prompt file, so a personal copy (data/prompts/personal/) replaces the
 * default list.
 */
export async function loadCharacterStates(): Promise<CharacterState[]> {
	let content: string;
	try {
		content = await readPrompt('character_states');
	} catch {
		return [];
	}
	const states: CharacterState[] = [];
	for (const line of content.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const [id, name, ...rest] = trimmed.split('|').map((part) => part.trim());
		if (id && name && rest.length > 0) states.push({ id, name, description: rest.join(' | ') });
	}
	return states;
}
