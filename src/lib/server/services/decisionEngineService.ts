import { readPrompt } from '../prompts';
import { processConditionals } from '../llm';
import { decisionEngineSettingsService } from './decisionEngineSettingsService';
import { callLlm } from './llmCallService';

const TEXT_DECISION_PROMPT_KEY = 'text_decision';

/** What the Decision LLM chose for a text reply. */
export interface TextDecision {
	sendImage: boolean;
	reason: string | null;
}

/**
 * Cupid-AI's decision engine, for the phone: before a character texts back,
 * the Decision LLM reads the thread and decides what goes with the reply
 * (`text_decision.txt`, plain `Key: value` lines, parsed by their prefix as
 * Cupid's `parseDecisionResponse` does). It never writes the reply itself.
 *
 * For now it only decides whether a photo goes with it.
 */
class DecisionEngineService {
	/**
	 * Throws when the call fails, so the caller can say so (Cupid fell back to
	 * "no" silently).
	 */
	async decideText({
		userId,
		characterName,
		userName,
		description,
		scenario,
		transcript,
		recentPhotos
	}: {
		userId: number;
		characterName: string;
		userName: string;
		description: string;
		scenario: string;
		transcript: string;
		/** A note that photos went out lately, or '' */
		recentPhotos: string;
	}): Promise<TextDecision> {
		const settings = await decisionEngineSettingsService.getUserSettings(userId);
		// Cards use {{char}} / {{user}} in their own text too
		const fill = (text: string) =>
			text.replace(/\{\{char\}\}/gi, () => characterName).replace(/\{\{user\}\}/gi, () => userName);
		// Values go in through functions, so `$&` in what people wrote stays literal
		const prompt = processConditionals(await readPrompt(TEXT_DECISION_PROMPT_KEY), { recent_photos: recentPhotos })
			.replace(/\{\{char\}\}/g, () => characterName)
			.replace(/\{\{user\}\}/g, () => userName)
			.replace(/\{\{description\}\}/g, () => fill(description))
			.replace(/\{\{scenario\}\}/g, () => scenario)
			.replace(/\{\{recent_photos\}\}/g, () => recentPhotos)
			.replace(/\{\{history\}\}/g, () => transcript)
			.replace(/\n{3,}/g, '\n\n')
			.trim();

		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'decision',
			logCharacterName: characterName,
			logUserName: userName
		});
		const decision = parseTextDecision(result.content);
		console.log(`🧠 Decision for ${characterName}:`, decision);
		return decision;
	}
}

/** Cupid's parser: each line by its label; anything missing stays "no". */
export function parseTextDecision(content: string): TextDecision {
	const decision: TextDecision = { sendImage: false, reason: null };
	for (const raw of content.split('\n')) {
		// Models sometimes bold or bullet the labels
		const line = raw.replace(/[*_`]/g, '').replace(/^\s*[-•]\s*/, '').trim();
		const value = (label: string) =>
			line.toLowerCase().startsWith(label.toLowerCase()) ? line.slice(label.length).trim() : null;
		const image = value('Send Image:');
		if (image !== null) decision.sendImage = image.toLowerCase().startsWith('yes');
		const reason = value('Reason:');
		if (reason) decision.reason = reason;
	}
	return decision;
}

export const decisionEngineService = new DecisionEngineService();
