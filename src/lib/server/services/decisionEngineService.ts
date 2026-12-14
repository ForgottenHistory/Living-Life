import { readPrompt } from '../prompts';
import { processConditionals } from '../llm';
import { decisionEngineSettingsService } from './decisionEngineSettingsService';
import { callLlm } from './llmCallService';

const TEXT_DECISION_PROMPT_KEY = 'text_decision';

/** What the Decision LLM chose for a text reply. */
export interface TextDecision {
	/** An emoji on your latest text, or null (most of the time) */
	reaction: string | null;
	sendImage: boolean;
	/** Their private inner monologue, when one was asked for */
	thought: string | null;
	reason: string | null;
}

/**
 * Cupid-AI's decision engine, for the phone: before a character texts back,
 * the Decision LLM reads the thread and decides what goes with the reply
 * (`text_decision.txt`, plain `Key: value` lines, parsed by their prefix as
 * Cupid's `parseDecisionResponse` does). It never writes the reply itself.
 *
 * It decides a reaction to your latest text (when there is a new one),
 * whether a photo goes with the reply (when one is possible) and, every few
 * replies, their private thought.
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
		lastText,
		canReact,
		canSendImage,
		wantThought,
		recentPhotos
	}: {
		userId: number;
		characterName: string;
		userName: string;
		description: string;
		scenario: string;
		transcript: string;
		/** Your texts the reply answers, or '' when there's nothing new (Generate): no reaction then */
		lastText: string;
		/** A new text of yours and not within the reaction gap: else no Reaction line */
		canReact: boolean;
		/** Image Tags set and not in the cooldown: else the prompt doesn't ask */
		canSendImage: boolean;
		/** A thought is due this reply (Cupid's every-N thought frequency) */
		wantThought: boolean;
		/** A note that photos went out lately, or '' */
		recentPhotos: string;
	}): Promise<TextDecision> {
		const settings = await decisionEngineSettingsService.getUserSettings(userId);
		// Cards use {{char}} / {{user}} in their own text too
		const fill = (text: string) =>
			text.replace(/\{\{char\}\}/gi, () => characterName).replace(/\{\{user\}\}/gi, () => userName);
		// Values go in through functions, so `$&` in what people wrote stays literal
		const prompt = processConditionals(await readPrompt(TEXT_DECISION_PROMPT_KEY), {
			recent_photos: canSendImage ? recentPhotos : '',
			image: canSendImage ? 'yes' : '',
			last_text: lastText,
			react: canReact && lastText ? 'yes' : '',
			thought: wantThought ? 'yes' : ''
		})
			.replace(/\{\{char\}\}/g, () => characterName)
			.replace(/\{\{user\}\}/g, () => userName)
			.replace(/\{\{description\}\}/g, () => fill(description))
			.replace(/\{\{scenario\}\}/g, () => scenario)
			.replace(/\{\{recent_photos\}\}/g, () => recentPhotos)
			.replace(/\{\{last_text\}\}/g, () => lastText)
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
		// Only what was asked for counts
		if (!canSendImage) decision.sendImage = false;
		if (!canReact || !lastText) decision.reaction = null;
		if (!wantThought) decision.thought = null;
		console.log(`🧠 Decision for ${characterName}:`, decision);
		return decision;
	}
}

/** Cupid's parser: each line by its label; anything missing stays "no". */
export function parseTextDecision(content: string): TextDecision {
	const decision: TextDecision = { reaction: null, sendImage: false, thought: null, reason: null };
	for (const raw of content.split('\n')) {
		// Models sometimes bold or bullet the labels
		const line = raw.replace(/[*_`]/g, '').replace(/^\s*[-•]\s*/, '').trim();
		const value = (label: string) =>
			line.toLowerCase().startsWith(label.toLowerCase()) ? line.slice(label.length).trim() : null;
		const reaction = value('Reaction:');
		// One emoji: anything after it (a word, a note in brackets) is dropped
		if (reaction && reaction.toLowerCase() !== 'none') decision.reaction = reaction.split(/\s/)[0].replace(/^["']|["']$/g, '') || null;
		const image = value('Send Image:');
		if (image !== null) decision.sendImage = image.toLowerCase().startsWith('yes');
		const thought = value('Thought:');
		if (thought) decision.thought = thought.replace(/^["']|["']$/g, '');
		const reason = value('Reason:');
		if (reason) decision.reason = reason;
	}
	return decision;
}

export const decisionEngineService = new DecisionEngineService();
