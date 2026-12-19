import { readPrompt } from '../prompts';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import type { PhaseId } from '$lib/game/clock';


export type ContentType =
	| 'description'
	| 'personality'
	| 'personality_generate'
	| 'scene_summary'
	| 'text_summary'
	| 'character_place'
	| 'scenario'
	| 'message_example'
	| 'greeting';

/** A character's own place as the Content LLM wrote it (`content_character_place.txt`). */
export interface GeneratedPlace {
	name: string;
	description: string;
	atPhase: Record<PhaseId, string>;
}

class ContentLlmService {
	/**
	 * Where a character lives, in this life's city: a name, what the place is,
	 * and a line per phase of the day, from their card. Throws when the answer
	 * is missing a line, rather than inventing one.
	 */
	async generatePlace({
		userId,
		characterName,
		description,
		cityName
	}: {
		userId: number;
		characterName: string;
		description: string;
		cityName: string;
	}): Promise<GeneratedPlace> {
		console.log(`📝 Content LLM imagining ${characterName}'s place...`);
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const prompt = (await this.loadPrompt('character_place'))
			.replace(/\{\{char\}\}/gi, () => characterName)
			.replace(/\{\{city\}\}/gi, () => cityName)
			// Last, and as a function: `$` in the card stays literal
			.replace(/\{\{input\}\}/gi, () => description);
		const response = await this.callContentLLM({
			messages: [{ role: 'user', content: prompt }],
			settings,
			contentType: 'character_place'
		});

		// `Key: value` lines, by prefix (as the decision engine's): asterisks and
		// quotes around them are the model's decoration
		const field = (key: string): string => {
			const line = response
				.split('\n')
				.map((l) => l.replace(/[*`]/g, '').trim())
				.find((l) => l.toLowerCase().startsWith(`${key.toLowerCase()}:`));
			const value = line?.slice(key.length + 1).trim().replace(/^"(.*)"$/, '$1') ?? '';
			if (!value) throw new Error(`The description of ${characterName}'s place had no ${key} line`);
			return value;
		};
		const place: GeneratedPlace = {
			name: field('Name'),
			description: field('Description'),
			atPhase: {
				morning: field('Morning'),
				afternoon: field('Afternoon'),
				evening: field('Evening'),
				night: field('Night')
			}
		};
		console.log(`📝 ${characterName}'s place: ${place.name}`);
		return place;
	}

	/**
	 * A stretch of texts as one paragraph (`content_text_summary.txt`): the
	 * texting counterpart of summariseScene. `when` is when the first text was sent.
	 */
	async summariseTexts({
		userId,
		when,
		participants,
		userName,
		transcript
	}: {
		userId: number;
		when: string;
		participants: string;
		userName: string;
		transcript: string;
	}): Promise<string> {
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const prompt = (await this.loadPrompt('text_summary'))
			.replace(/\{\{when\}\}/gi, () => when)
			.replace(/\{\{participants\}\}/gi, () => participants)
			.replace(/\{\{user\}\}/gi, () => userName)
			// Last, and as a function: `$` in what people wrote stays literal
			.replace(/\{\{transcript\}\}/gi, () => transcript);

		const response = await this.callContentLLM({
			messages: [{ role: 'user', content: prompt }],
			settings,
			contentType: 'text_summary'
		});
		return response.trim().replace(/^summary\s*:\s*/i, '').trim();
	}

	/**
	 * Load a content prompt from file (always reads fresh from disk)
	 */
	async loadPrompt(type: ContentType): Promise<string> {
		try {
			const content = await readPrompt(`content_${type}`);
			return content.trim();
		} catch (error) {
			console.error(`Failed to load content prompt for ${type}, using default:`, error);
			return `Rewrite the following ${type.replace('_', ' ')} to be clean and well-formatted:\n\n{{input}}\n\nRewritten:`;
		}
	}

	/**
	 * Write a character's profile from scratch, out of their description.
	 * Ported from Tenants.
	 *
	 * Distinct from rewriting `personality`: this reads the DESCRIPTION and always
	 * builds fresh, so it works on the common case of a card that never had a
	 * personality at all — rewriting has nothing to chew on there. Returned for
	 * review; the player saves it through the normal field save.
	 */
	async generatePersonality({
		userId,
		characterName,
		description
	}: {
		userId: number;
		characterName: string;
		description: string;
	}): Promise<string> {
		console.log(`📝 Content LLM writing personality for ${characterName}...`);

		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const promptTemplate = await this.loadPrompt('personality_generate');

		const prompt = promptTemplate
			.replace(/\{\{char\}\}/gi, characterName)
			.replace(/\{\{input\}\}/gi, description);

		const response = await this.callContentLLM({
			messages: [{ role: 'user', content: prompt }],
			settings,
			contentType: 'personality_generate'
		});

		console.log(`📝 Content LLM finished writing personality`);
		return response.trim();
	}

	/**
	 * Condense an ended encounter into what the character will remember of it.
	 * Ported from Tenants' summariseScene, without its threads and rumours: one
	 * paragraph, plain text.
	 */
	async summariseScene({
		userId,
		place,
		weekday,
		day,
		time,
		participants,
		userName,
		transcript
	}: {
		userId: number;
		place: string;
		weekday: string;
		day: number | null;
		time: string;
		participants: string;
		userName: string;
		transcript: string;
	}): Promise<string> {
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const template = await this.loadPrompt('scene_summary');
		const when = [weekday && day !== null ? `${weekday}, day ${day}` : '', time].filter(Boolean).join(', ');

		const prompt = template
			.replace(/\{\{place\}\}/gi, () => place)
			.replace(/\{\{when\}\}/gi, () => when || 'unknown')
			.replace(/\{\{participants\}\}/gi, () => participants)
			.replace(/\{\{user\}\}/gi, () => userName)
			// Last, and as a function: `$` in what people said stays literal
			.replace(/\{\{transcript\}\}/gi, () => transcript);

		const response = await this.callContentLLM({
			messages: [{ role: 'user', content: prompt }],
			settings,
			contentType: 'scene_summary'
		});
		// Models sometimes label it anyway
		return response.trim().replace(/^summary\s*:\s*/i, '').trim();
	}

	/**
	 * Rewrite character metadata using Content LLM
	 */
	async rewriteContent({
		userId,
		type,
		input
	}: {
		userId: number;
		type: ContentType;
		input: string;
	}): Promise<string> {
		try {
			console.log(`📝 Content LLM rewriting ${type}...`);

			// Get user's Content LLM settings
			const settings = await contentLlmSettingsService.getUserSettings(userId);
			console.log(`📝 Using Content LLM settings:`, {
				provider: settings.provider,
				model: settings.model,
				temperature: settings.temperature
			});

			// Load prompt template
			const promptTemplate = await this.loadPrompt(type);

			// Replace {{input}} placeholder
			const prompt = promptTemplate.replace('{{input}}', input);

			// Call LLM
			const response = await this.callContentLLM({
				messages: [{ role: 'user', content: prompt }],
				settings,
				contentType: type
			});

			console.log(`📝 Content LLM finished rewriting ${type}`);
			return response.trim();
		} catch (error: any) {
			console.error(`❌ Content LLM failed to rewrite ${type}:`, error.message);
			throw error;
		}
	}

	/**
	 * Call Content LLM with specific settings
	 */
	private async callContentLLM({
		messages,
		settings,
		contentType = 'content'
	}: {
		messages: { role: string; content: string }[];
		settings: any;
		contentType?: string;
	}): Promise<string> {
		const result = await callLlm({
			messages,
			settings,
			logType: `content-${contentType}`,
			logCharacterName: 'Content LLM'
		});
		return result.content;
	}
}

export const contentLlmService = new ContentLlmService();
