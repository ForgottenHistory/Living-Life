import { readPrompt } from '../prompts';
import { processConditionals } from '../llm';
import { decisionEngineSettingsService } from './decisionEngineSettingsService';
import { callLlm } from './llmCallService';
import type { CharacterState } from '../characterStates';
import type { PaymentPlan } from '$lib/game/payments';

const TEXT_DECISION_PROMPT_KEY = 'text_decision';
const PROACTIVE_DECISION_PROMPT_KEY = 'text_proactive_decision';

/** What the Decision LLM chose for a text reply. */
export interface TextDecision {
	/** An emoji on your latest text, or null (most of the time) */
	reaction: string | null;
	sendImage: boolean;
	/** Money they send you or ask you for, or null (most of the time) */
	payment: PaymentPlan | null;
	/** Their private inner monologue, when one was asked for */
	thought: string | null;
	/** Mood, goal and state, when they were asked for (null goal/state = none) */
	characterMood: string | null;
	characterGoal: string | null;
	/** A state id from the list, or null */
	characterState: string | null;
	reason: string | null;
}

/**
 * Cupid-AI's decision engine, for the phone: before a character texts back,
 * the Decision LLM reads the thread and decides what goes with the reply
 * (`text_decision.txt`, plain `Key: value` lines, parsed by their prefix as
 * Cupid's `parseDecisionResponse` does). It never writes the reply itself.
 *
 * It decides a reaction to your latest text (when there is a new one),
 * whether a photo or money goes with the reply (when it's possible), every few
 * replies their private thought, and (when due) their mood, goal and state.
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
		canSpare,
		wantThought,
		wantMood,
		states,
		currentContext,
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
		/** The most they could send you now (0: they can only ask); null = no money with this reply, and the prompt doesn't ask */
		canSpare: number | null;
		/** A thought is due this reply (Cupid's every-N thought frequency) */
		wantThought: boolean;
		/** Mood, goal and state are due (Cupid's triggers) */
		wantMood: boolean;
		/** The states to pick from (character_states.txt) */
		states: CharacterState[];
		/** Their current mood, goal and state, as the reply sees them, or '' */
		currentContext: string;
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
			money: canSpare !== null ? 'yes' : '',
			thought: wantThought ? 'yes' : '',
			mood: wantMood ? 'yes' : '',
			current_context: currentContext
		})
			.replace(/\{\{money_limit\}\}/g, () =>
				canSpare
					? `The most {{char}} can spare for {{user}} right now is $${canSpare}. Less is normal`
					: `{{char}} has nothing to spare for {{user}} right now: never "send"`
			)
			.replace(/\{\{char\}\}/g, () => characterName)
			.replace(/\{\{user\}\}/g, () => userName)
			.replace(/\{\{description\}\}/g, () => fill(description))
			.replace(/\{\{scenario\}\}/g, () => scenario)
			.replace(/\{\{recent_photos\}\}/g, () => recentPhotos)
			.replace(/\{\{last_text\}\}/g, () => lastText)
			.replace(/\{\{current_context\}\}/g, () => currentContext)
			.replace(
				/\{\{available_states\}\}/g,
				() => states.map((s) => `    - "${s.id}" = ${s.name}: ${s.description}`).join('\n') || '    (no states configured)'
			)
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
		if (canSpare === null) decision.payment = null;
		else if (decision.payment?.kind === 'gift') {
			const amount = Math.min(decision.payment.amount, canSpare);
			decision.payment = amount > 0 ? { ...decision.payment, amount } : null;
		}
		if (!canReact || !lastText) decision.reaction = null;
		if (!wantThought) decision.thought = null;
		if (!wantMood) {
			decision.characterMood = null;
			decision.characterGoal = null;
			decision.characterState = null;
		} else if (decision.characterState && !states.some((s) => s.id === decision.characterState)) {
			// Not one of ours: no state rather than an unknown one
			console.log(`🎭 Unknown state "${decision.characterState}" dropped`);
			decision.characterState = null;
		}
		console.log(`🧠 Decision for ${characterName}:`, decision);
		return decision;
	}

	/**
	 * Cupid-AI's proactive decision: should they text you now, unprompted?
	 * Yes by default; no only when a timing expectation in the thread is still
	 * open ("text me at 5", "I'll message you when I'm done").
	 * `text_proactive_decision.txt`, `Should Send:` / `Reason:` lines. Throws
	 * when the call fails.
	 */
	async decideProactive({
		userId,
		characterName,
		userName,
		description,
		scenario,
		transcript,
		gap
	}: {
		userId: number;
		characterName: string;
		userName: string;
		description: string;
		scenario: string;
		transcript: string;
		/** How long since the last text, e.g. "13 hours 3 minutes" */
		gap: string;
	}): Promise<{ shouldSend: boolean; reason: string | null }> {
		const settings = await decisionEngineSettingsService.getUserSettings(userId);
		const fill = (text: string) =>
			text.replace(/\{\{char\}\}/gi, () => characterName).replace(/\{\{user\}\}/gi, () => userName);
		const prompt = (await readPrompt(PROACTIVE_DECISION_PROMPT_KEY))
			.replace(/\{\{char\}\}/g, () => characterName)
			.replace(/\{\{user\}\}/g, () => userName)
			.replace(/\{\{description\}\}/g, () => fill(description))
			.replace(/\{\{scenario\}\}/g, () => scenario)
			.replace(/\{\{gap\}\}/g, () => gap)
			.replace(/\{\{history\}\}/g, () => transcript)
			.trim();
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'decision',
			logCharacterName: characterName,
			logUserName: userName
		});
		// Cupid's parser: the line by its label, "no" when it's missing
		let shouldSend = false;
		let reason: string | null = null;
		for (const line of result.content.split('\n')) {
			const clean = line.replace(/[*`]/g, '').trim();
			if (/^should send:/i.test(clean)) shouldSend = clean.split(':')[1].trim().toLowerCase().startsWith('yes');
			else if (/^reason:/i.test(clean)) reason = clean.slice(clean.indexOf(':') + 1).trim() || null;
		}
		console.log(`📨 Proactive decision for ${characterName}: ${shouldSend ? 'SEND' : "DON'T SEND"} - ${reason}`);
		return { shouldSend, reason };
	}
}

/** Cupid's parser: each line by its label; anything missing stays "no". */
export function parseTextDecision(content: string): TextDecision {
	const decision: TextDecision = {
		reaction: null,
		sendImage: false,
		payment: null,
		thought: null,
		characterMood: null,
		characterGoal: null,
		characterState: null,
		reason: null
	};
	let note = '';
	for (const raw of content.split('\n')) {
		// Models sometimes bold or bullet the labels
		// (not every `_`: state ids like at_work have them)
		const line = raw
			.replace(/[*`]/g, '')
			.replace(/^\s*[-•]\s*/, '')
			.replace(/^__|__$/g, '')
			.trim();
		const value = (label: string) =>
			line.toLowerCase().startsWith(label.toLowerCase()) ? line.slice(label.length).trim() : null;
		const reaction = value('Reaction:');
		// One emoji: anything after it (a word, a note in brackets) is dropped
		if (reaction && reaction.toLowerCase() !== 'none') decision.reaction = reaction.split(/\s/)[0].replace(/^["']|["']$/g, '') || null;
		const image = value('Send Image:');
		if (image !== null) decision.sendImage = image.toLowerCase().startsWith('yes');
		const unquote = (v: string) => v.replace(/^["']|["']$/g, '');
		// "send 20", "request $1,200.50"
		const money = value('Money:')?.match(/^["'\[]?(send|request)\b\D*(\d[\d,]*(?:\.\d+)?)/i);
		if (money) {
			const amount = Math.round(Number(money[2].replace(/,/g, '')) * 100) / 100;
			if (amount > 0) decision.payment = { kind: money[1].toLowerCase() === 'send' ? 'gift' : 'request', amount, note: '' };
		}
		const moneyNote = value('Money Note:');
		if (moneyNote && !/^["'\[]?none\b/i.test(moneyNote)) note = unquote(moneyNote);
		const mood = value('Character Mood:');
		if (mood) decision.characterMood = unquote(mood);
		const goal = value('Character Goal:');
		if (goal && goal.toLowerCase() !== 'none') decision.characterGoal = unquote(goal);
		const state = value('Character State:');
		if (state && state.toLowerCase() !== 'none') decision.characterState = unquote(state).toLowerCase();
		const thought = value('Thought:');
		if (thought) decision.thought = thought.replace(/^["']|["']$/g, '');
		const reason = value('Reason:');
		if (reason) decision.reason = reason;
	}
	if (decision.payment) decision.payment.note = note;
	return decision;
}

export const decisionEngineService = new DecisionEngineService();
