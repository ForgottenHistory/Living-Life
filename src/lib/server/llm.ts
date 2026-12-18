import { stripMetaNotes } from './metaNotes';
import { llmService } from './services/llmService';
import { llmLogService } from './services/llmLogService';
import { personaService } from './services/personaService';
import { lorebookService } from './services/lorebookService';
import { logger } from './utils/logger';
import type { Message, Character, LlmSettings } from './db/schema';
import { readPrompt } from './prompts';
import type { ImpersonateStyle } from '$lib/types/chat';

/**
 * Fallbacks for when the prompt files are missing. The real prompts live in
 * data/prompts (chat_system.txt, chat_impersonate.txt), edited on the Prompts page.
 */
const DEFAULT_SYSTEM_PROMPT = `{{writing_style}}

You are {{char}}.

{{description}}

Personality: {{personality}}

{{example_dialogue}}

{{#if user_description}}You are talking to {{user}}.

{{user_description}}
{{/if}}

Scenario: {{scenario}}

CONVERSATION SO FAR:
{{history}}

Write {{char}}'s next reply in this roleplay chat with {{user}}.`;

const DEFAULT_IMPERSONATE_PROMPT = `Write the next message as {{user}} in this roleplay chat with {{char}}.

{{#if user_description}}WHO YOU ARE WRITING AS:
{{user_description}}

{{/if}}SITUATION:
{{scenario}}

CONVERSATION SO FAR:
{{history}}

Write ONLY {{user}}'s message, nothing else. No name prefix, no commentary.`;

// The Prompts page saves `${category}_${name}`, so these are the prompts it edits
const SYSTEM_PROMPT_KEY = 'chat_system';
const IMPERSONATE_PROMPT_KEY = 'chat_impersonate';
const WRITING_STYLE_KEY = 'writing_style';

/** Your personal version if you have one, else the default, else `fallback`. */
async function readPromptFile(key: string, fallback: string): Promise<string> {
	try {
		return await readPrompt(key);
	} catch {
		return fallback;
	}
}

interface TemplateVariables {
	char: string;
	user: string;
	/** Who the player is — active persona description, or their profile bio. */
	user_description: string;
	personality: string;
	scenario: string;
	description: string;
	writing_style: string;
	/** The World panel's state (mood, position, clothes…), when there is one. */
	world?: string;
}

/**
 * {{#if name}}…{{/if}} and {{#unless name}}…{{/unless}}: kept when the variable
 * is non-empty (or empty, for unless). Ported from Tenants' promptUtils.
 */
export function processConditionals(template: string, variables: Record<string, string>): string {
	return template
		.replace(/\{\{#if\s+(\w+)\}\}([\s\S]*?)\{\{\/if\}\}/g, (_m, name, content) =>
			variables[name] ? content : ''
		)
		.replace(/\{\{#unless\s+(\w+)\}\}([\s\S]*?)\{\{\/unless\}\}/g, (_m, name, content) =>
			variables[name] ? '' : content
		);
}

/**
 * Fill a chat prompt: conditionals first, then variables, then the example
 * dialogue and the conversation. Ported from Tenants' chatGeneration.
 *
 * Example dialogue and history are positioned by their placeholders. A prompt
 * without one gets the block appended instead, so an older or hand-edited prompt
 * can't silently drop the conversation.
 */
function buildPrompt(
	template: string,
	variables: TemplateVariables,
	exampleDialogue: string,
	history: string
): string {
	// Cards and personas use {{char}} / {{user}} in their own text too ("{{char}}
	// is {{user}}'s neighbour"). Those are filled before the text goes in —
	// inserted afterwards, they would reach the model as literal braces. Cards
	// vary in case ({{Char}}, {{USER}}), so this match ignores it.
	const fill = (text: string) =>
		text.replace(/\{\{char\}\}/gi, () => variables.char).replace(/\{\{user\}\}/gi, () => variables.user);

	// Every value goes in through a function: a plain string replacement reads
	// `$&` or `$1` in someone's text as a pattern and mangles it.
	let prompt = processConditionals(template, { ...variables })
		.replace(/\{\{char\}\}/g, () => variables.char)
		.replace(/\{\{user\}\}/g, () => variables.user)
		.replace(/\{\{user_description\}\}/g, () => fill(variables.user_description))
		.replace(/\{\{personality\}\}/g, () => fill(variables.personality))
		.replace(/\{\{scenario\}\}/g, () => fill(variables.scenario))
		.replace(/\{\{description\}\}/g, () => fill(variables.description))
		.replace(/\{\{writing_style\}\}/g, () => variables.writing_style)
		.replace(/\{\{world\}\}/g, () => fill(variables.world ?? ''));

	const exampleBlock = exampleDialogue ? `Example Dialogue:\n${fill(exampleDialogue)}` : '';
	if (prompt.includes('{{example_dialogue}}')) {
		prompt = prompt.replace(/\{\{example_dialogue\}\}/g, () => exampleBlock);
	} else if (exampleBlock) {
		prompt += `\n\n${exampleBlock}`;
	}

	// Replaced last and as a function, so `$` in what people wrote is kept literally
	if (prompt.includes('{{history}}')) {
		prompt = prompt.replace(/\{\{history\}\}/g, () => history);
	} else if (history) {
		prompt += `\n\nCONVERSATION SO FAR:\n${history}`;
	}

	// Collapse the gaps left by empty blocks
	return prompt.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * The conversation as a transcript, one `Name: line` per message. Narration
 * isn't anyone's line, so it's labelled as such.
 */
function formatHistory(conversationHistory: Message[], characterName: string, userName: string): string {
	return conversationHistory
		.map((msg) => {
			let name = userName;
			if (msg.role === 'assistant') name = msg.senderName || characterName;
			else if (msg.role === 'narrator') name = 'Narrator';
			// Markers (a text thread's TIME PASSED and IN PERSON lines, an
			// encounter's number swap) read as they are
			else if (msg.role === 'system') return msg.content;
			return `${name}: ${msg.content}`;
		})
		.join('\n\n');
}

interface ChatCompletionResult {
	content: string;
	reasoning: string | null;
}

/**
 * Generate a chat completion for a character conversation
 * @param conversationHistory - Array of previous messages in the conversation
 * @param character - Character card data
 * @param settings - User's LLM settings
 * @param messageType - Type of message for logging ('chat', 'regenerate', 'swipe')
 * @param scenarioOverride - The conversation's own scenario (an encounter's place
 *   and time), used instead of the card's. Null/undefined keeps the card's.
 * @param promptKey - The system prompt to build on: `chat_system` (in person) by
 *   default, `text_system` for texting. Same variables either way.
 * @returns Generated assistant message content and reasoning
 */
export async function generateChatCompletion(
	conversationHistory: Message[],
	character: Character,
	settings: LlmSettings,
	messageType: string = 'chat',
	scenarioOverride?: string | null,
	promptKey: string = SYSTEM_PROMPT_KEY
): Promise<ChatCompletionResult> {
	// Parse character card data
	let characterData: any = {};
	try {
		characterData = JSON.parse(character.cardData);
		// Handle both v1 and v2 character card formats
		if (characterData.data) {
			characterData = characterData.data;
		}
	} catch (error) {
		console.error('Failed to parse character card data:', error);
		throw new Error('Invalid character card data');
	}

	// Get active user info (persona or default profile)
	const userInfo = await personaService.getActiveUserInfo(settings.userId);
	const userName = userInfo.name;

	const [basePrompt, writingStyle] = await Promise.all([
		readPromptFile(promptKey, DEFAULT_SYSTEM_PROMPT),
		readPromptFile(WRITING_STYLE_KEY, '')
	]);

	let finalSystemPrompt = buildPrompt(
		basePrompt,
		{
			char: character.name || 'Character',
			user: userName,
			user_description: userInfo.description || '',
			personality: characterData.personality || '',
			scenario: scenarioOverride || characterData.scenario || '',
			// The profile saves edits to the description column, so it wins over the card
			description: character.description || characterData.description || '',
			writing_style: writingStyle
		},
		characterData.mes_example || '',
		formatHistory(conversationHistory, character.name || 'Character', userName)
	);

	// The card's own `system_prompt` is deliberately NOT appended (as in Tenants).
	// It landed after everything else, including the length and formatting rules
	// that close chat_system.txt, so a card written for another frontend silently
	// overrode them.

	// Add lorebook/world info context based on conversation keywords
	const lorebookContext = await lorebookService.buildLorebookContext(
		settings.userId,
		character.id,
		conversationHistory.map((m) => ({ content: m.content }))
	);
	if (lorebookContext) {
		finalSystemPrompt += `\n\n${lorebookContext}`;
	}

	// One system message: the conversation is in it, as a transcript (Tenants)
	const formattedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
		{ role: 'system', content: finalSystemPrompt.trim() }
	];

	// Log prompt for debugging (keep last 5 per type)
	const logId = llmLogService.savePromptLog(
		formattedMessages,
		messageType,
		character.name || 'Character',
		userName
	);

	logger.info(`Generating ${messageType} completion`, {
		character: character.name,
		user: userName,
		model: settings.model,
		messageCount: formattedMessages.length
	});

	// Call LLM service with user settings
	const response = await llmService.createChatCompletion({
		messages: formattedMessages,
		userId: settings.userId,
		model: settings.model,
		temperature: settings.temperature,
		maxTokens: settings.maxTokens
	});

	logger.success(`Generated ${messageType} completion`, {
		character: character.name,
		model: response.model,
		contentLength: response.content.length,
		reasoningLength: response.reasoning?.length || 0,
		tokensUsed: response.usage?.total_tokens
	});

	// Log response for debugging (matching ID to prompt)
	llmLogService.saveResponseLog(response.content, response.content, messageType, logId, response);

	return {
		// Notes to the reader ("…between consenting adults…") are never the reply
		content: stripMetaNotes(response.content),
		reasoning: response.reasoning || null
	};
}

/**
 * Generate an impersonation message (AI writes as the user)
 * @param conversationHistory - Array of previous messages in the conversation
 * @param character - Character card data
 * @param settings - User's LLM settings
 * @param style - Tone: 'impersonate' uses chat_impersonate, the others impersonate_<style> (Tenants)
 * @param scenarioOverride - The conversation's own scenario (an encounter's place,
 *   time and memories), used instead of the card's
 * @returns Generated user message content
 */
export async function generateImpersonation(
	conversationHistory: Message[],
	character: Character,
	settings: LlmSettings,
	style: ImpersonateStyle = 'impersonate',
	scenarioOverride?: string | null,
	world = '',
	/** A text thread: `text_impersonate` / `text_impersonate_<style>`, texts rather than roleplay */
	texting = false
): Promise<string> {
	// Parse character card data
	let characterData: any = {};
	try {
		characterData = JSON.parse(character.cardData);
		// Handle both v1 and v2 character card formats
		if (characterData.data) {
			characterData = characterData.data;
		}
	} catch (error) {
		console.error('Failed to parse character card data:', error);
		throw new Error('Invalid character card data');
	}

	// Get active user info (persona or default profile)
	const userInfo = await personaService.getActiveUserInfo(settings.userId);
	const userName = userInfo.name;

	const plainKey = texting ? 'text_impersonate' : IMPERSONATE_PROMPT_KEY;
	const basePrompt = await readPromptFile(
		style === 'impersonate' ? plainKey : `${texting ? 'text_' : ''}impersonate_${style}`,
		DEFAULT_IMPERSONATE_PROMPT
	);

	let impersonatePrompt = buildPrompt(
		basePrompt,
		{
			char: character.name || 'Character',
			user: userName,
			// Impersonation writes AS the player, so who they are matters most here
			user_description: userInfo.description || '',
			personality: characterData.personality || '',
			scenario: scenarioOverride || characterData.scenario || '',
			// The profile saves edits to the description column, so it wins over the card
			description: character.description || characterData.description || '',
			writing_style: await readPromptFile(WRITING_STYLE_KEY, ''),
			world
		},
		'',
		formatHistory(conversationHistory, character.name || 'Character', userName)
	);

	// Add lorebook/world info context based on conversation keywords
	const lorebookContext = await lorebookService.buildLorebookContext(
		settings.userId,
		character.id,
		conversationHistory.map((m) => ({ content: m.content }))
	);
	if (lorebookContext) {
		impersonatePrompt += `\n\n${lorebookContext}`;
	}

	// One system message: the conversation is in it, as a transcript (Tenants)
	const formattedMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
		{ role: 'system', content: impersonatePrompt.trim() }
	];

	// Log prompt for debugging
	const logId = llmLogService.savePromptLog(
		formattedMessages,
		'impersonate',
		character.name || 'Character',
		userName
	);

	logger.info(`Generating impersonation (${style})`, {
		character: character.name,
		style,
		user: userName,
		model: settings.model,
		messageCount: formattedMessages.length
	});

	// Call LLM service with user settings
	const response = await llmService.createChatCompletion({
		messages: formattedMessages,
		userId: settings.userId,
		model: settings.model,
		temperature: settings.temperature,
		maxTokens: settings.maxTokens
	});

	logger.success(`Generated impersonation`, {
		character: character.name,
		model: response.model,
		contentLength: response.content.length,
		tokensUsed: response.usage?.total_tokens
	});

	// Log response for debugging
	llmLogService.saveResponseLog(response.content, response.content, 'impersonate', logId, response);

	return stripMetaNotes(response.content);
}
