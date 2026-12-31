import { db } from '../db';
import { profileBlock } from '$lib/game/profile';
import { characters, conversations, games, messages, textSummaries, users } from '../db/schema';
import type { Character, Contact, Conversation, Game, Message } from '../db/schema';
import { and, asc, eq, gte, inArray } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { estimateTokens, memoryService } from './memoryService';
import { personaService } from './personaService';
import { llmSettingsService } from './llmSettingsService';
import { generateChatCompletion, generateImpersonation, processConditionals } from '../llm';
import type { ImpersonateStyle } from '$lib/types/chat';
import { durationLabel, hourLabel, minutesBetween, phaseAt, TEXT_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
import { buildTimeline, stampLabel, timePassedNote, type InPerson } from './textTimeLines';
import { getLocation } from '$lib/game/city';
import { MEETUP_WAIT_HOURS, meetupOf, meetupOver, minutesUntilMeetup, type Meetup } from '$lib/game/meetups';
import { spendTimeAwake } from '$lib/game/needs';
import { TEXT_CHARISMA_XP } from '$lib/game/training';
import { lifeService } from './lifeService';
import { readPrompt } from '../prompts';
import { metInPerson } from './matchScenario';
import { DATING_APP_NAME, SOCIAL_APP_NAME, isAppMatch, isLensContact } from '$lib/game/apps';
import { isWrongNumberContact } from '$lib/game/unknownNumbers';
import { isWebContact } from '$lib/game/web';
import { peopleService } from './peopleService';
import { paymentService } from './paymentService';
import { formatMoney } from '$lib/game/money';
import type { PaymentPlan, ThreadMessage } from '$lib/game/payments';
import { decisionEngineService } from './decisionEngineService';
import { imageTagGenerationService } from './imageTagGenerationService';
import { sdService } from './sdService';
import { sdSettingsService } from './sdSettingsService';
import { parseSdImage, sdImageContent } from '$lib/sdImage';
import { getSocketServer } from '../socket';
import { loadCharacterStates, type CharacterState } from '../characterStates';
import fs from 'fs/promises';
import path from 'path';

const IMAGES_DIR = 'data/images';
/** Replies looked back over for "photos lately" (Cupid's last 5 assistant messages) */
const RECENT_REPLIES = 5;

const TEXT_PROMPT_KEY = 'text_system';

/**
 * Compaction, Cupid-AI's defaults: once the thread takes COMPACT_THRESHOLD_PERCENT
 * of the room the prompt has for it, its oldest stretches are swapped for their
 * summaries until it's under COMPACT_TARGET_PERCENT, never touching the latest
 * KEEP_UNCOMPACTED texts. Unlike Cupid, nothing is deleted: it's the prompt only.
 */
const COMPACT_THRESHOLD_PERCENT = 90;
const COMPACT_TARGET_PERCENT = 70;
const KEEP_UNCOMPACTED = 30;

/** What a text costs in the transcript: its words plus the sender's name. */
const textCost = (m: Message) => estimateTokens(m.content) + 4;

/** What the decision brought: a photo or money to go with the reply, or why not when something failed. */
interface Outcome {
	/** The image row's content (`[SD_IMAGE]…`) and what's in the picture */
	photo?: { content: string; inPicture: string };
	/** Money they send or ask for: only planned, it moves once the reply is written */
	payment?: PaymentPlan;
	problem?: string;
}

export interface TextThread {
	conversation: Conversation;
	game: Game;
	character: Character;
	contact: Contact;
}

/**
 * Texting the people whose numbers you have. One thread per contact per life:
 * a conversation marked `isTextThread`, so it stays out of the encounter list
 * and encounter memory. Each text you send takes TEXT_MINUTES, and the reply
 * is written at the new time on `text_system.txt` (Cupid-AI's texting rules,
 * reworded for people you met in the city).
 *
 * Not while you're in a live encounter: you're talking to someone in person.
 */
class TextService {
	/**
	 * Your thread with a contact in the active life, created the first time it's
	 * opened. Null if there's no active life or they're not in your phone.
	 */
	/**
	 * You don't text someone who's right here (your encounter, engaged or not),
	 * and you don't text anyone while you're talking to someone in person.
	 */
	private assertCanText(game: Game, character: { id: number; name: string }): void {
		if (game.encounterCharacterId === character.id) {
			throw new GameActionError(`${character.name} is right here. Talk to them in person.`, 409);
		}
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}
	}

	async open(userId: number, characterId: number): Promise<TextThread | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.userId, userId), eq(games.isActive, true)))
			.limit(1);
		if (!game) return null;
		const contact = await contactService.get(game.id, characterId);
		if (!contact) return null;
		const [character] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
		if (!character) return null;

		let [conversation] = await db
			.select()
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, game.id),
					eq(conversations.characterId, characterId),
					eq(conversations.isTextThread, true)
				)
			)
			.limit(1);
		if (!conversation) {
			[conversation] = await db
				.insert(conversations)
				// Not a library chat (gameId set), and never the active one, as with encounters
				.values({ userId, characterId, gameId: game.id, isActive: false, isTextThread: true })
				.returning();
		}
		return { conversation, game, character, contact };
	}

	async getMessages(conversationId: number): Promise<Message[]> {
		return db
			.select()
			.from(messages)
			.where(eq(messages.conversationId, conversationId))
			.orderBy(messages.createdAt, messages.id);
	}

	/**
	 * The thread's messages, all marked read: what the thread page shows after
	 * anything you do there. Their texts after `lastReadMessageId` are unread
	 * (the phone's badges); rewritten rows get new ids, so this runs after each.
	 */
	async seen(conversationId: number): Promise<ThreadMessage[]> {
		const all = await this.getMessages(conversationId);
		const lastId = all.reduce((max, m) => Math.max(max, m.id), 0);
		await db.update(conversations).set({ lastReadMessageId: lastId }).where(eq(conversations.id, conversationId));
		return paymentService.withPayments(all);
	}

	/**
	 * Cupid-AI's proactive message: a contact, picked at random from your
	 * phone, texts you out of the blue. When is `gameService.maybeTextFirst`'s
	 * call (textPacing.ts). Run in the background, never awaited: it costs no
	 * time and the text arrives when it's written, stamped at `game`'s time.
	 * False when there's nobody to text you; true once someone was picked,
	 * even if they then decide not to.
	 *
	 * The first text since swapping numbers is an icebreaker
	 * (`text_proactive_first.txt`) and always goes. Later ones ask the Decision
	 * LLM first (`text_proactive_decision.txt`: yes unless a timing expectation
	 * in the thread is still open), then write a fresh opener
	 * (`text_proactive.txt` with a random style from `text_openers.txt`). The
	 * thread comes with the meetings they remember, so they can bring one up.
	 * Like a reply, the decision engine may add a photo and sets a new mood.
	 * The sidebar hears of it over the socket (`text-received`, the user's room)
	 * and shows it unread. Failures are only logged: nobody is waiting on it.
	 */
	async textFirst(game: Game, userId: number): Promise<boolean> {
		const people = (await contactService.list(game)).filter((c) => !c.nearby);
		if (people.length === 0) return false;
		const pick = people[Math.floor(Math.random() * people.length)];
		const thread = await this.open(userId, pick.characterId);
		// The life must still be this one, and nobody must be with you by now
		if (!thread || thread.game.id !== game.id || thread.game.encounterConversationId !== null) return false;
		const { conversation, character, contact } = thread;

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const raw = await this.getMessages(conversation.id);
		const last = [...raw].reverse().find((m) => m.sentDay !== null);
		const since = last ? { day: last.sentDay!, hour: last.sentHour ?? 0, minute: last.sentMinute ?? 0 } : contact;
		const gapMinutes = Math.max(0, minutesBetween(since, game));
		const first = raw.length === 0;
		const gap = `${durationLabel(gapMinutes)} after ${first ? 'swapping numbers' : 'the last text'}`;
		console.log(`📨 ${character.name} may text first (${gap})`);

		const scenario = await this.buildScenario(thread, game, userId, userInfo.name);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversation.id));
		const history = await this.promptHistory(thread, raw, userId, userInfo, scenario);

		if (!first) {
			let card: Record<string, unknown> = {};
			try {
				const parsed = JSON.parse(character.cardData);
				card = parsed.data ?? parsed;
			} catch {
				// The description column is enough
			}
			const decision = await decisionEngineService.decideProactive({
				userId,
				characterName: character.name,
				userName: userInfo.name,
				description: character.description || (typeof card.description === 'string' ? card.description : ''),
				scenario,
				transcript: transcriptOf(history, character.name, userInfo.name),
				gap: durationLabel(gapMinutes)
			});
			if (!decision.shouldSend) return true;
		}

		const outcome = await this.decide(thread, raw, history, scenario, userId, userInfo.name, { proactive: true });
		if (outcome.problem) console.error(`📨 ${character.name}'s text: ${outcome.problem}`);
		const note = await readPrompt(first ? 'text_proactive_first' : 'text_proactive');
		const filled = fillProactive(note, {
			char: character.name,
			user: userInfo.name,
			gap,
			gap_note: gapNote(gapMinutes),
			opener: first ? '' : await randomOpener()
		});
		const reply = await generateChatCompletion(
			history,
			character,
			settings,
			'text',
			`${await this.replyScenario(scenario, outcome, thread, userInfo.name)}\n\n${filled}`,
			TEXT_PROMPT_KEY
		);
		const lines = [...(outcome.photo ? [outcome.photo.content] : []), ...splitLines(reply.content)];
		if (lines.length === 0) return true;
		await this.writeReply(thread, lines, game, reply.reasoning);
		getSocketServer()
			?.to(`user-${userId}`)
			.emit('text-received', { characterId: character.id, name: character.name });
		return true;
	}

	/**
	 * Meetups you didn't turn up to: once they've waited MEETUP_WAIT_HOURS
	 * (meetupOver), the plan is cleared and they text you about it, in character
	 * (`text_stood_up.txt`). After any clock-moving action outside a live
	 * encounter; fire and forget, like textFirst: it costs no time, and
	 * failures are only logged. During a live encounter it waits (no texts
	 * while you're with someone), so the next action after it does it. Someone
	 * who's right here as your encounter doesn't text; the plan just goes.
	 */
	missedMeetups(gameId: number, userId: number): void {
		this.missedMeetupsNow(gameId, userId).catch((error) =>
			console.error(`Failed to check missed meetups for game ${gameId}:`, error)
		);
	}

	async missedMeetupsNow(gameId: number, userId: number): Promise<void> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game || game.encounterConversationId !== null) return;
		for (const person of await contactService.list(game)) {
			const meetup = person.meetup;
			if (!meetup || !meetupOver(meetup, game)) continue;
			// Cleared first, and only by one caller: actions in a row don't text twice
			if (!(await contactService.clearMeetupIf(game.id, person.characterId, meetup))) continue;
			if (person.nearby) continue;
			await peopleService.stoodUp(game, person.characterId);
			await this.textStoodUp(game, userId, person.characterId, meetup);
		}
	}

	/** Their text(s) after you didn't show up, at `game`'s time. */
	private async textStoodUp(game: Game, userId: number, characterId: number, meetup: Meetup): Promise<void> {
		const gaveUp = meetup.hour + MEETUP_WAIT_HOURS;
		await this.textAbout(game, userId, characterId, 'text_stood_up', {
			place: getLocation(meetup.locationId).name,
			when: `${weekdayLabel(meetup.day)} (day ${meetup.day}) at ${hourLabel(meetup.hour)}`,
			gave_up: hourLabel(gaveUp % 24)
		});
	}

	/**
	 * They text you out of the blue about something that happened (a stood-up
	 * meetup, a favour), on the prompt `key` with its placeholders filled
	 * (`{{char}}`, `{{user}}` and `{{now}}` always), at the time it is now.
	 * Like any text out of the blue, the decision engine sets a new mood and
	 * may add a photo, and the sidebar hears of it. Nothing while you're
	 * talking to someone in person, or when they're right here, or in another
	 * life by now: returns false then, true once the text is in.
	 */
	async textAbout(game: Game, userId: number, characterId: number, key: string, values: Record<string, string>): Promise<boolean> {
		const thread = await this.open(userId, characterId);
		if (!thread || thread.game.id !== game.id) return false;
		const now = thread.game;
		if (now.encounterConversationId !== null || now.encounterCharacterId === characterId) return false;
		const { conversation, character } = thread;
		console.log(`📨 ${character.name} texts (${key})`);

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const raw = await this.getMessages(conversation.id);
		const scenario = await this.buildScenario(thread, now, userId, userInfo.name);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversation.id));
		const history = await this.promptHistory(thread, raw, userId, userInfo, scenario);

		const outcome = await this.decide(thread, raw, history, scenario, userId, userInfo.name, { proactive: true });
		if (outcome.problem) console.error(`📨 ${character.name}'s text: ${outcome.problem}`);
		const note = fillProactive(await readPrompt(key), {
			...values,
			char: character.name,
			user: userInfo.name,
			now: `${weekdayLabel(now.day)} (day ${now.day}), ${timeLabel(now.hour, now.minute)}`
		});
		const reply = await generateChatCompletion(
			history,
			character,
			settings,
			'text',
			`${await this.replyScenario(scenario, outcome, thread, userInfo.name)}\n\n${note}`,
			TEXT_PROMPT_KEY
		);
		const lines = [...(outcome.photo ? [outcome.photo.content] : []), ...splitLines(reply.content)];
		if (lines.length === 0) return false;
		await this.writeReply(thread, lines, now, reply.reasoning);
		getSocketServer()
			?.to(`user-${userId}`)
			.emit('text-received', { characterId: character.id, name: character.name });
		return true;
	}

	/**
	 * A notice in the thread (role 'system', Cupid-AI's system messages): a line
	 * stamped at the game's time, shown as a pill and read in the timeline as
	 * it is, so the character knows. Returns the thread.
	 */
	async notice(userId: number, characterId: number, content: string): Promise<Message[] | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game } = thread;
		await db.insert(messages).values({
			conversationId: conversation.id,
			role: 'system',
			content,
			sentDay: game.day,
			sentHour: game.hour,
			sentMinute: game.minute
		});
		return this.seen(conversation.id);
	}

	/**
	 * The thread's notice for a meetup planned or called off: "[Albin and Mara
	 * planned to meet at Corner Café, Tuesday (day 2) at 18:00]". Returns the
	 * thread.
	 */
	async meetupNotice(userId: number, characterId: number, meetup: Meetup, calledOff: boolean): Promise<Message[] | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const place = getLocation(meetup.locationId).name;
		const content = calledOff
			? `[${userName} called off meeting ${thread.character.name} at ${place}]`
			: `[${userName} and ${thread.character.name} planned to meet at ${place}, ${weekdayLabel(meetup.day)} (day ${meetup.day}) at ${hourLabel(meetup.hour)}]`;
		return this.notice(userId, characterId, content);
	}

	/** The `{{scenario}}` for a reply: how you know each other, where you are, when it is, and what they remember. */
	private async buildScenario(thread: TextThread, game: Game, userId: number, userName: string): Promise<string> {
		const { character, contact } = thread;
		const swappedAt = getLocation(contact.locationId).name;
		// Matched on the dating app (datingService) rather than met in person
		const howTheyMet = isAppMatch(contact.locationId)
			? `They matched on ${DATING_APP_NAME}, a dating app, on ${stampLabel(contact)}, in the city of ${game.cityName}` +
				((await metInPerson(game.id, character.id))
					? ', and have since met in person.'
					: ", and haven't met in person yet: they know each other only from their profiles and these texts.")
			: isLensContact(contact.locationId)
				? `They followed each other on ${SOCIAL_APP_NAME}, a social app, and got talking there on ${stampLabel(contact)}, in the city of ${game.cityName}` +
					((await metInPerson(game.id, character.id))
						? ', and have since met in person.'
						: ", and haven't met in person yet: they know each other only from their posts and these texts.")
				: isWrongNumberContact(contact.locationId)
					? `${character.name} texted ${userName}'s number by mistake on ${stampLabel(contact)}, meaning to text someone else, and the two of them got talking anyway, in the city of ${game.cityName}` +
						((await metInPerson(game.id, character.id))
							? ', and have since met in person.'
							: ". They've never met in person: they know each other only from these texts.")
					: isWebContact(contact.locationId)
						? `${character.name} noticed ${userName} somewhere in the city of ${game.cityName} without speaking, and posted about it on Missed Connections, a website. ${userName} saw the post and answered on ${stampLabel(contact)}` +
							((await metInPerson(game.id, character.id))
								? ', and they have since met in person.'
								: ". They haven't properly met yet: they know each other only from that and these texts.")
						: `They met in person and swapped numbers on ${stampLabel(contact)} at ${swappedAt}, in the city of ${game.cityName}.`;
		const lines = [
			[
				`${userName} and ${character.name} are texting.`,
				howTheyMet,
				`It is now ${weekdayLabel(game.day)} ${phaseAt(game.hour).label.toLowerCase()}, ${timeLabel(game.hour, game.minute)}.`,
				`${userName} is at ${getLocation(game.locationId).name}.`,
				`Where ${character.name} is and what they're doing right now is up to ${character.name}: something that fits the time of day and who they are, and fits anything they've already said in this thread.`
			].join(' ')
		];
		// A meetup you've planned (Plan a meetup), while it's still on
		const meetup = meetupOf(contact);
		if (meetup && !meetupOver(meetup, game)) {
			const place = getLocation(meetup.locationId);
			const started = minutesUntilMeetup(meetup, game) <= 0;
			const when = `${weekdayLabel(meetup.day)} (day ${meetup.day}) at ${hourLabel(meetup.hour)}`;
			const until = hourLabel((meetup.hour + MEETUP_WAIT_HOURS) % 24);
			// Their own place (Meet at their place): you're coming over
			lines.push(
				place.ownerCharacterId === character.id
					? `${character.name} has invited ${userName} over to their place, ${place.name}, on ${when}.` +
							(started ? ` That's now: ${character.name} is at home expecting ${userName} until ${until}.` : '')
					: `${userName} and ${character.name} have agreed to meet at ${place.name} on ${when}.` +
							(started ? ` That's now: ${character.name} is at ${place.name} waiting for ${userName} until ${until}.` : '')
			);
		}
		// Your life as it shows: home, job, skills (profile.ts)
		const profile = profileBlock(game, userName);
		if (profile) lines.push(profile);
		// Coworkers, regulars, how close you are, a favour asked (peopleService)
		lines.push(...(await peopleService.scenarioLines(game, character, userName, { locationId: null })));
		// The season, a roommate, a party of yours (goals: homeLifeService)
		lines.push(...(await (await import('./homeLifeService')).homeLifeService.scenarioLines(game, character, userName)));
		// What they remember of meeting you in person is in the thread itself,
		// where it happened (see promptHistory)
		return lines.join('\n');
	}

	/**
	 * The thread for a prompt, as one timeline: texts, TIME PASSED markers, and
	 * the encounters they remember ("[IN PERSON - …]" + summary) where they
	 * happened, within the scene-memory budget. Ends with a TIME PASSED note
	 * when your latest texts came after a gap or a meeting. `until` leaves out
	 * meetings after that moment (a reroll of an older reply).
	 */
	private async promptHistory(
		thread: TextThread,
		history: Message[],
		userId: number,
		userInfo: { name: string; description: string | null },
		scenario: string,
		until?: { day: number; hour: number; minute: number }
	): Promise<Message[]> {
		const { game, character, conversation } = thread;
		const userName = userInfo.name;
		history = await this.compact(thread, history, userId, userInfo, scenario);
		// Not this thread's own summaries: the whole thread is already here
		const memories = await memoryService.recallMemoriesFor(game.id, character.id, userId, conversation.id);
		const limit = until ? (until.day * 24 + until.hour) * 60 + until.minute : null;
		const inPerson: InPerson[] = memories
			.filter((m) => limit === null || m.day === null || (m.day * 24 + (m.hour ?? 0)) * 60 + (m.minute ?? 0) <= limit)
			.map((m) => ({ day: m.day, hour: m.hour, minute: m.minute, place: m.place, summary: m.summary }));

		const timeline = buildTimeline(history, inPerson);
		const note = timePassedNote(history, inPerson, userName);
		if (note) {
			timeline.push({ ...timeline[timeline.length - 1], id: -timeline.length - 1, role: 'system', content: note });
		}
		return timeline;
	}

	/**
	 * The thread for the prompt, compacted if it's grown too long for it
	 * (Cupid-AI's compaction, prompt only: the texts stay in the thread). The
	 * room is the context window less the reply and the rest of the prompt.
	 * Over the threshold, the oldest summarised stretches (text_summaries, the
	 * same ones encounters recall) replace their texts until it's under the
	 * target. Older texts not summarised yet are summarised first.
	 */
	private async compact(
		thread: TextThread,
		history: Message[],
		userId: number,
		userInfo: { name: string; description: string | null },
		scenario: string
	): Promise<Message[]> {
		if (history.length <= KEEP_UNCOMPACTED) return history;
		const { character, conversation } = thread;
		const settings = await llmSettingsService.getUserSettings(userId);
		let card: Record<string, unknown> = {};
		try {
			const parsed = JSON.parse(character.cardData);
			card = parsed.data ?? parsed;
		} catch {
			// The reply would fail on it anyway; count what's left
		}
		const fixed = estimateTokens(
			[
				await readPrompt(TEXT_PROMPT_KEY),
				character.description || card.description,
				card.mes_example,
				userInfo.description,
				scenario
			]
				.filter((part) => typeof part === 'string')
				.join('\n')
		);
		const room = settings.contextWindow - settings.maxTokens - fixed;
		const threshold = (room * COMPACT_THRESHOLD_PERCENT) / 100;
		const target = (room * COMPACT_TARGET_PERCENT) / 100;
		let total = history.reduce((sum, m) => sum + textCost(m), 0);
		if (total < threshold) return history;

		// The latest texts are never compacted
		const keepFrom = history[history.length - KEEP_UNCOMPACTED].id;
		const summaries = () =>
			db
				.select()
				.from(textSummaries)
				.where(eq(textSummaries.conversationId, conversation.id))
				.orderBy(asc(textSummaries.lastMessageId));
		let stretches = await summaries();
		const summarisedTo = stretches.at(-1)?.lastMessageId ?? 0;
		const older = history.filter((m) => m.id > summarisedTo && m.id < keepFrom);
		if (older.length > 0) {
			try {
				await memoryService.summariseThreadUpTo(conversation, userId, userInfo.name, older[older.length - 1].id);
				stretches = await summaries();
			} catch (error) {
				// Compacts what's already summarised
				console.error(`Failed to summarise older texts in thread ${conversation.id}:`, error);
			}
		}

		let out = history;
		let from = 0;
		for (const [i, stretch] of stretches.entries()) {
			if (total < target || stretch.lastMessageId >= keepFrom) break;
			const covered = out.filter((m) => m.id > from && m.id <= stretch.lastMessageId);
			from = stretch.lastMessageId;
			if (covered.length === 0) continue;
			// Dated by its last text, so the time markers after it measure from there
			const end = covered[covered.length - 1];
			const summary: Message = {
				...end,
				id: -1_000_000 - i,
				role: 'system',
				content: `[EARLIER TEXTS, SUMMARISED - from ${stampLabel(stretch)}]\n${stretch.summary}`
			};
			const at = out.indexOf(covered[0]);
			const gone = new Set(covered.map((m) => m.id));
			out = [...out.slice(0, at), summary, ...out.slice(at).filter((m) => !gone.has(m.id))];
			total += textCost(summary) - covered.reduce((sum, m) => sum + textCost(m), 0);
		}
		return out;
	}

	/**
	 * Send a text. Takes TEXT_MINUTES (needs move, but as in encounter chat you
	 * don't pass out mid-thread), then they answer at the new time.
	 */
	async send(
		userId: number,
		characterId: number,
		text: string
	): Promise<{ messages: Message[]; game: Game; problems: string[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;

		this.assertCanText(game, character);

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);

		// One row per line, as Cupid-AI stores texts: each bubble is its own
		// message, so it can be edited or deleted on its own. An empty send (the
		// Generate button) sends nothing: they text again. It still takes the
		// minute a text does.
		const lines = splitLines(text);
		if (lines.length > 0) {
			await db.insert(messages).values(
				lines.map((line) => ({
					conversationId: conversation.id,
					role: 'user' as const,
					content: line,
					senderName: userInfo.name,
					senderAvatar: userInfo.avatarData,
					sentDay: game.day,
					sentHour: game.hour,
					sentMinute: game.minute
				}))
			);
		}

		// Like encounter chat, you don't pass out mid-thread
		const next = spendTimeAwake(game, TEXT_MINUTES);
		const [updatedGame] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				minute: next.minute,
				hunger: next.hunger,
				fatigue: next.fatigue,
				// Texting builds a little charisma (only texts you actually send)
				...(lines.length > 0 ? { skills: (await lifeService.gainSkill(game, 'charisma', TEXT_CHARISMA_XP)).skills } : {}),
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();

		const scenario = await this.buildScenario(thread, updatedGame, userId, userInfo.name);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversation.id));
		const raw = await this.getMessages(conversation.id);
		const history = await this.promptHistory(thread, raw, userId, userInfo, scenario);
		const outcome = await this.decide(thread, raw, history, scenario, userId, userInfo.name, { money: true });

		let reply: { content: string; reasoning: string | null };
		try {
			reply = await generateChatCompletion(
				history,
				character,
				settings,
				'text',
				await this.replyScenario(scenario, outcome, thread, userInfo.name),
				TEXT_PROMPT_KEY
			);
		} catch (error) {
			// Your text stays, as in encounter chat; say why there's no answer.
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}

		// The photo goes first, then what they wrote with it
		const replyLines = [...(outcome.photo ? [outcome.photo.content] : []), ...splitLines(reply.content)];
		if (replyLines.length === 0) {
			throw new GameActionError(`${character.name} couldn't answer: the reply came back empty`, 502);
		}
		// Money goes above the text that comes with it
		const paidGame = outcome.payment
			? await paymentService.make(updatedGame, conversation.id, character, userInfo.name, outcome.payment)
			: updatedGame;
		await this.writeReply(thread, replyLines, updatedGame, reply.reasoning);

		return {
			messages: await this.seen(conversation.id),
			game: paidGame,
			problems: outcome.problem ? [outcome.problem] : []
		};
	}

	/**
	 * Cupid-AI's decision engine, before a reply. The Decision LLM decides:
	 *
	 * - a **reaction** to your latest texts (an emoji, rarely): stored on your
	 *   last text (`messages.reaction`), not on the reply, whose rows are
	 *   rewritten by versions; sent over the socket at once (Cupid's early
	 *   reaction), so it shows while they're typing. Nothing new from you
	 *   (Generate) means no reaction. A reroll decides it again. Spaced out:
	 *   not within `users.textReactionCooldown` texts of yours since the last
	 *   one (the prompt doesn't ask then).
	 * - every `users.textThoughtFrequency` replies, their **thought** (private
	 *   inner monologue): sent over the socket and shown for a moment over
	 *   their picture, never saved (Cupid's).
	 * - whether a **photo** goes with the reply: if so the Image LLM picks tags
	 *   for it from the thread and the place and time, and SD renders it on top
	 *   of the character's base appearance (`imageTags`). Like Cupid, only
	 *   characters with Image Tags send photos (the picture can't stay them
	 *   otherwise), and not within the cooldown (`users.textImageCooldown`
	 *   replies); the prompt doesn't ask then.
	 *
	 * - whether **money** goes with the reply, sent to you or asked for
	 *   (paymentService): only on a reply to a send of yours (`money`; a
	 *   reroll doesn't move money again), not while a request of theirs is
	 *   open, and not within `users.textMoneyCooldown` replies.
	 *
	 * With nothing to decide there's no call. `raw` is the thread before the
	 * reply; `history` the same as the reply prompt sees it. Failures don't stop
	 * the reply: it goes without, and the problem is returned to be shown.
	 */
	private async decide(
		thread: TextThread,
		raw: Message[],
		history: Message[],
		scenario: string,
		userId: number,
		userName: string,
		{ proactive = false, money = false }: { proactive?: boolean; money?: boolean } = {}
	): Promise<Outcome> {
		const { character, conversation } = thread;
		const baseTags = character.imageTags?.trim() ?? '';
		const [user] = await db
			.select({
				cooldown: users.textImageCooldown,
				reactionGap: users.textReactionCooldown,
				moneyGap: users.textMoneyCooldown,
				thoughtEvery: users.textThoughtFrequency,
				moodEvery: users.textMoodFrequency
			})
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		const replies = replyRuns(raw);
		const lastPhoto = replies.findLastIndex((run) => run.some((m) => parseSdImage(m.content)));
		const sinceLast = lastPhoto === -1 ? Infinity : replies.length - 1 - lastPhoto;
		const canSendImage = !!baseTags && sinceLast >= (user?.cooldown ?? 0);

		let canPay = false;
		if (money) {
			const last = await paymentService.latest(thread.game.id, character.id);
			// The reply that came with it isn't one between
			const since = last ? replyRuns(raw.slice(raw.findIndex((m) => m.id === last.messageId) + 1)).length - 1 : Infinity;
			canPay = last?.state !== 'open' && since >= (user?.moneyGap ?? 0);
		}

		// Your texts this reply answers: the run of yours that ends the thread
		// (notices, like a planned meetup, aren't texts)
		const texts = raw.filter((m) => m.role !== 'system');
		let from = texts.length;
		while (from > 0 && texts[from - 1].role === 'user') from--;
		const yours = texts.slice(from);
		// Reactions are spaced out: at least `textReactionCooldown` texts of
		// yours between them. Your earlier texts, not this one (a reroll's own
		// reaction is decided again)
		const earlier = sendRuns(texts.slice(0, from));
		const lastReacted = earlier.findLastIndex((run) => run.some((m) => m.reaction));
		const textsBetween = lastReacted === -1 ? Infinity : earlier.length - 1 - lastReacted;
		const canReact = yours.length > 0 && textsBetween >= (user?.reactionGap ?? 0);
		// Cupid's thought frequency: every Nth reply of theirs (this one counted)
		const thoughtEvery = user?.thoughtEvery ?? 0;
		const wantThought = thoughtEvery > 0 && (replies.length + 1) % thoughtEvery === 0;
		// Mood, goal and state, Cupid's triggers: none yet, time passed (or a
		// meeting) before your latest texts (the closing TIME PASSED note; the
		// old ones no longer apply), or every Nth reply
		// A text out of the blue starts fresh, as Cupid resets mood for one
		const timePassed =
			proactive || (history.at(-1)?.role === 'system' && history.at(-1)!.content.startsWith('[TIME PASSED'));
		const moodEvery = user?.moodEvery ?? 0;
		const wantMood =
			!conversation.characterMood || timePassed || (moodEvery > 0 && (replies.length + 1) % moodEvery === 0);
		const states = wantMood || conversation.characterState ? await loadCharacterStates() : [];
		if (!canSendImage && !canPay && !canReact && !wantThought && !wantMood) {
			// Nothing to decide; a reroll inside the gap drops its old reaction
			if (yours.length > 0) await this.setReaction(conversation.id, yours[yours.length - 1].id, null);
			return {};
		}

		const recent = replies.slice(-RECENT_REPLIES).filter((run) => run.some((m) => parseSdImage(m.content))).length;
		const transcript = transcriptOf(history, character.name, userName);
		let card: Record<string, unknown> = {};
		try {
			const parsed = JSON.parse(character.cardData);
			card = parsed.data ?? parsed;
		} catch {
			// The description column is enough
		}

		let sendImage: boolean;
		let payment: PaymentPlan | undefined;
		try {
			const decision = await decisionEngineService.decideText({
				userId,
				characterName: character.name,
				userName,
				description: character.description || (typeof card.description === 'string' ? card.description : ''),
				scenario,
				transcript,
				lastText: yours.map((m) => m.content).join('\n'),
				canReact,
				canSendImage,
				canPay,
				wantThought,
				wantMood,
				states,
				currentContext: [
					timePassed ? '' : characterContext(wantMood ? { ...conversation, characterGoal: null } : conversation, states),
					wantMood ? usedGoal(conversation, character.name) : ''
				]
					.filter(Boolean)
					.join('\n'),
				recentPhotos:
					recent > 0
						? `RECENT PHOTOS: ${character.name} sent ${recent} photo${recent === 1 ? '' : 's'} in their last few replies. Space them out!`
						: ''
			});
			sendImage = decision.sendImage;
			payment = decision.payment ?? undefined;
			if (yours.length > 0) await this.setReaction(conversation.id, yours[yours.length - 1].id, decision.reaction);
			if (wantMood) {
				// Cupid keeps the old mood when none came back; goal and state are set or cleared
				const next = {
					characterMood: decision.characterMood ?? (timePassed ? null : conversation.characterMood),
					characterGoal: decision.characterGoal,
					characterState: decision.characterState
				};
				await db.update(conversations).set(next).where(eq(conversations.id, conversation.id));
				Object.assign(conversation, next);
				getSocketServer()
					?.to(`conversation-${conversation.id}`)
					.emit('text-character', {
						mood: next.characterMood,
						goal: next.characterGoal,
						state: states.find((st) => st.id === next.characterState)?.name ?? null
					});
			}
			// Shown for a moment and never saved, as in Cupid
			if (decision.thought) {
				getSocketServer()?.to(`conversation-${conversation.id}`).emit('text-thought', { thought: decision.thought });
			}
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			return { problem: `The Decision LLM failed, so there's no reaction${canSendImage ? ' or photo' : ''}: ${reason}` };
		}
		if (!sendImage) return { payment };

		// Earlier photos as the prompt sees them, and whether time has passed
		// (a TIME PASSED or IN PERSON marker) since the last: they've changed
		const photoAt = history.flatMap((m, i) => (m.role === 'assistant' && m.content.startsWith('[Photo: ') ? [i] : []));
		const previousPhotos = photoAt.map((i) => {
			const tags = history[i].content.slice('[Photo: '.length, -1);
			return tags.startsWith(`${baseTags}, `) ? tags.slice(baseTags.length + 2) : tags;
		});
		const photosOutdated =
			photoAt.length > 0 &&
			history
				.slice(photoAt[photoAt.length - 1] + 1)
				.some((m) => m.role === 'system' && /^\[(TIME PASSED|IN PERSON)/.test(m.content));
		let generatedTags: string;
		try {
			generatedTags = await imageTagGenerationService.generateTextPhotoTags({
				userId,
				characterName: character.name,
				userName,
				baseTags,
				contextualTags: character.contextualTags || '',
				scenario,
				transcript,
				previousPhotos,
				timePassed: photosOutdated,
				moodState: characterContext(conversation, states, true)
			});
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			return { payment, problem: `${character.name} meant to send a photo, but the Image LLM failed: ${reason}` };
		}
		if (!generatedTags) {
			return { payment, problem: `${character.name} meant to send a photo, but the Image LLM chose no tags for it.` };
		}

		const sd = await sdSettingsService.getUserSettings(userId);
		const result = await sdService.generateImage({
			characterTags: baseTags,
			contextTags: generatedTags,
			settings: {
				steps: sd.steps,
				cfgScale: sd.cfgScale,
				sampler: sd.sampler,
				scheduler: sd.scheduler,
				enableHr: sd.enableHr,
				hrScale: sd.hrScale,
				hrUpscaler: sd.hrUpscaler,
				hrSteps: sd.hrSteps,
				denoisingStrength: sd.denoisingStrength,
				enableAdetailer: sd.enableAdetailer,
				adetailerModel: sd.adetailerModel,
				mainPrompt: sd.mainPrompt,
				negativePrompt: sd.negativePrompt,
				model: sd.model,
				width: sd.width,
				height: sd.height,
				randomizeOrientation: sd.randomizeOrientation
			},
			mainPromptOverride: character.mainPromptOverride || undefined,
			negativePromptOverride: character.negativePromptOverride || undefined
		});
		if (!result.success || !result.imageBuffer) {
			return { payment, problem: `${character.name} meant to send a photo, but Stable Diffusion failed: ${result.error || 'no image'}` };
		}

		await fs.mkdir(IMAGES_DIR, { recursive: true });
		const filename = `${conversation.id}_${Date.now()}.png`;
		await fs.writeFile(path.join(IMAGES_DIR, filename), result.imageBuffer);
		const inPicture = `${baseTags}, ${generatedTags}`;
		return { payment, photo: { content: sdImageContent(`/api/images/${filename}`, inPicture), inPicture } };
	}

	/** Their reaction on a text of yours, sent over the socket at once so it shows before the reply. */
	private async setReaction(conversationId: number, messageId: number, reaction: string | null): Promise<void> {
		await db.update(messages).set({ reaction }).where(eq(messages.id, messageId));
		getSocketServer()?.to(`conversation-${conversationId}`).emit('text-reaction', { messageId, reaction });
	}

	/**
	 * The scenario for the reply itself, with notes for this reply only (never
	 * stored): their mood, goal and state (Cupid's "Current Mood: … let this
	 * influence your tone"); with a photo, `text_photo.txt`, so they write what
	 * goes with it; without, `text_no_photo.txt`, since models otherwise fake
	 * one ("*sends a pic*") when the decision or the cooldown said no. The same
	 * for money (`text_money.txt`, `text_no_money.txt`).
	 */
	private async replyScenario(scenario: string, outcome: Outcome, thread: TextThread, userName: string): Promise<string> {
		const { character, conversation } = thread;
		const context = characterContext(conversation, conversation.characterState ? await loadCharacterStates() : []);
		const note = (await readPrompt(outcome.photo ? 'text_photo' : 'text_no_photo'))
			.replace(/\{\{photo\}\}/g, () => outcome.photo?.inPicture ?? '')
			.replace(/\{\{char\}\}/g, () => character.name)
			.replace(/\{\{user\}\}/g, () => userName)
			.trim();
		const payment = outcome.payment;
		const money = processConditionals(await readPrompt(payment ? 'text_money' : 'text_no_money'), {
			gift: payment?.kind === 'gift' ? 'yes' : '',
			request: payment?.kind === 'request' ? 'yes' : ''
		})
			.replace(/\{\{amount\}\}/g, () => formatMoney(payment?.amount ?? 0))
			.replace(/\{\{note\}\}/g, () => (payment?.note ? ` ("${payment.note}")` : ''))
			.replace(/\{\{char\}\}/g, () => character.name)
			.replace(/\{\{user\}\}/g, () => userName)
			.trim();
		return [scenario, context, note, money].filter(Boolean).join('\n\n');
	}

	/**
	 * Your next text, written for you (plain or in a tone). Fills the input for
	 * review: never sent, and takes no time.
	 */
	async impersonate(userId: number, characterId: number, style: ImpersonateStyle): Promise<string | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		this.assertCanText(game, character);
		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const scenario = await this.buildScenario(thread, game, userId, userInfo.name);
		const history = await this.promptHistory(thread, await this.getMessages(conversation.id), userId, userInfo, scenario);
		const content = await generateImpersonation(history, character, settings, style, scenario, '', true);
		return content.trim();
	}

	/**
	 * Their reply that ends the thread: the rows after your last text (none if
	 * yours is last). Notices (role 'system', a planned meetup) aren't texts: a
	 * reply before one is still the last reply, and one between two replies
	 * (you answered a favour, or money moved) keeps them apart.
	 */
	private lastReply(all: Message[]): Message[] {
		const end = all.findLastIndex((m) => m.role !== 'system') + 1;
		let start = end;
		while (start > 0 && all[start - 1].role === 'assistant') start--;
		return all.slice(start, end);
	}

	/** Your answer to money they've asked for in the thread. Takes no time. */
	async answerPayment(
		userId: number,
		characterId: number,
		paymentId: number,
		pay: boolean
	): Promise<{ messages: ThreadMessage[]; game: Game } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const updated = await paymentService.answer(game, conversation.id, character, userName, paymentId, pay);
		return { messages: await this.seen(conversation.id), game: updated };
	}

	/**
	 * Save a reply, one row per line. The first row carries the reply's
	 * versions (`swipes`: whole replies, `currentSwipe`), since a reply is
	 * several rows.
	 */
	private async writeReply(
		thread: TextThread,
		lines: string[],
		at: { day: number; hour: number; minute: number },
		reasoning: string | null,
		versions?: { swipes: string[]; current: number }
	): Promise<void> {
		const { conversation, character } = thread;
		await db.insert(messages).values(
			lines.map((line, i) => ({
				conversationId: conversation.id,
				role: 'assistant' as const,
				content: line,
				senderName: character.name,
				senderAvatar: character.thumbnailData || character.imageData,
				reasoning: i === 0 ? reasoning : null,
				swipes: i === 0 && versions ? JSON.stringify(versions.swipes) : null,
				currentSwipe: i === 0 && versions ? versions.current : 0,
				sentDay: at.day,
				sentHour: at.hour,
				sentMinute: at.minute
			}))
		);
	}

	private async replaceReply(
		thread: TextThread,
		reply: Message[],
		content: string,
		reasoning: string | null,
		versions: { swipes: string[]; current: number }
	): Promise<void> {
		const first = reply[0];
		const at =
			first.sentDay !== null && first.sentHour !== null && first.sentMinute !== null
				? { day: first.sentDay, hour: first.sentHour, minute: first.sentMinute }
				: thread.game;
		await db.delete(messages).where(inArray(messages.id, reply.map((m) => m.id)));
		await this.writeReply(thread, splitLines(content), at, reasoning, versions);
	}

	/** A reply's versions, from its first row; a reply without any is its own only version. */
	private versionsOf(reply: Message[]): { swipes: string[]; current: number } {
		const whole = reply.map((m) => m.content).join('\n');
		try {
			const swipes = reply[0].swipes ? JSON.parse(reply[0].swipes) : null;
			if (Array.isArray(swipes) && swipes.length > 0) {
				return { swipes, current: Math.min(reply[0].currentSwipe ?? 0, swipes.length - 1) };
			}
		} catch {
			// Unreadable versions: start over from what's shown
		}
		return { swipes: [whole], current: 0 };
	}

	/**
	 * Write their last reply again, as another version of it. A reroll of the
	 * same moment: written at the time it was sent, and takes no time. Only the
	 * reply that ends the thread.
	 */
	async reroll(userId: number, characterId: number): Promise<{ messages: Message[]; problems: string[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const { conversation, game, character } = thread;
		this.assertCanText(game, character);

		const all = await this.getMessages(conversation.id);
		const reply = this.lastReply(all);
		if (reply.length === 0) {
			throw new GameActionError('There is no reply of theirs to redo.', 409);
		}

		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		// The time it was written, not now: you may have done things since
		const first = reply[0];
		const at =
			first.sentDay !== null && first.sentHour !== null && first.sentMinute !== null
				? { ...game, day: first.sentDay, hour: first.sentHour, minute: first.sentMinute }
				: game;
		const scenario = await this.buildScenario(thread, at, userId, userInfo.name);
		const before = all.slice(0, all.indexOf(reply[0]));
		const history = await this.promptHistory(thread, before, userId, userInfo, scenario, at);
		// A reroll decides again: this version may come with a photo or without
		const outcome = await this.decide(thread, before, history, scenario, userId, userInfo.name);
		// Money that came with it has moved already: this version goes with it too
		const paid = await paymentService.latest(game.id, character.id);
		if (paid && before.at(-1)?.id === paid.messageId) outcome.payment = paid;

		let generated: { content: string; reasoning: string | null };
		try {
			generated = await generateChatCompletion(
				history,
				character,
				settings,
				'swipe',
				await this.replyScenario(scenario, outcome, thread, userInfo.name),
				TEXT_PROMPT_KEY
			);
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		}
		const content = [...(outcome.photo ? [outcome.photo.content] : []), ...splitLines(generated.content)].join('\n');
		if (!content) {
			throw new GameActionError(`${character.name} couldn't answer: the reply came back empty`, 502);
		}

		const { swipes } = this.versionsOf(reply);
		swipes.push(content);
		await this.replaceReply(thread, reply, content, generated.reasoning, { swipes, current: swipes.length - 1 });
		return { messages: await this.seen(conversation.id), problems: outcome.problem ? [outcome.problem] : [] };
	}

	/** Show another version of their last reply (`index` into its versions). Takes no time. */
	async showVersion(userId: number, characterId: number, index: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		const all = await this.getMessages(thread.conversation.id);
		const reply = this.lastReply(all);
		if (reply.length === 0) {
			throw new GameActionError('There is no reply of theirs to switch.', 409);
		}
		const { swipes } = this.versionsOf(reply);
		if (!Number.isInteger(index) || index < 0 || index >= swipes.length) {
			throw new GameActionError('No such version.', 400);
		}
		await this.replaceReply(thread, reply, swipes[index], null, { swipes, current: index });
		return { messages: await this.seen(thread.conversation.id) };
	}

	/**
	 * After an edit or a delete: the reply that ends the thread keeps the
	 * version it shows matching its rows, so flipping back to it later shows
	 * what you left. Older replies' versions are never shown.
	 */
	private async syncVersions(conversationId: number): Promise<void> {
		const reply = this.lastReply(await this.getMessages(conversationId));
		if (reply.length === 0 || !reply[0].swipes) return;
		const { swipes, current } = this.versionsOf(reply);
		swipes[current] = reply.map((m) => m.content).join('\n');
		await db
			.update(messages)
			.set({ swipes: JSON.stringify(swipes), currentSwipe: current })
			.where(eq(messages.id, reply[0].id));
	}

	private async findInThread(thread: TextThread, messageId: number): Promise<Message> {
		const [message] = await db
			.select()
			.from(messages)
			.where(and(eq(messages.id, messageId), eq(messages.conversationId, thread.conversation.id)))
			.limit(1);
		if (!message) throw new GameActionError('That text is not in this thread.', 404);
		return message;
	}

	/** Change one text (a bubble). Takes no time. */
	async editText(userId: number, characterId: number, messageId: number, content: string): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		await this.findInThread(thread, messageId);
		await db.update(messages).set({ content }).where(eq(messages.id, messageId));
		await this.syncVersions(thread.conversation.id);
		return { messages: await this.seen(thread.conversation.id) };
	}

	/** Delete one text and everything after it, as in an encounter. The clock stays. */
	async deleteFrom(userId: number, characterId: number, messageId: number): Promise<{ messages: Message[] } | null> {
		const thread = await this.open(userId, characterId);
		if (!thread) return null;
		await this.findInThread(thread, messageId);
		await db
			.delete(messages)
			.where(and(eq(messages.conversationId, thread.conversation.id), gte(messages.id, messageId)));
		await this.syncVersions(thread.conversation.id);
		return { messages: await this.seen(thread.conversation.id) };
	}
}

/** Their replies in a thread: each run of their texts with nothing of yours between. */
function replyRuns(all: Message[]): Message[][] {
	const runs: Message[][] = [];
	let current: Message[] = [];
	for (const m of all) {
		if (m.role === 'assistant') current.push(m);
		else if (current.length > 0) {
			runs.push(current);
			current = [];
		}
	}
	if (current.length > 0) runs.push(current);
	return runs;
}

/**
 * A thread's mood, goal and state as Cupid-AI's buildCurrentStatus words them
 * for the reply (and the decision's context), or '' when none is set.
 * `forImage`: the image tag prompt's shorter form (Cupid's), no goal.
 */
function characterContext(conversation: Conversation, states: CharacterState[], forImage = false): string {
	const state = states.find((s) => s.id === conversation.characterState);
	if (forImage) {
		return [
			conversation.characterMood && `Character's current mood: ${conversation.characterMood}`,
			state && `Character's current state/situation: ${state.name} - ${state.description}`
		]
			.filter(Boolean)
			.join('\n');
	}
	return [
		conversation.characterMood &&
			`Current Mood: ${conversation.characterMood} - Let this influence your tone and responses.`,
		conversation.characterGoal &&
			`Current Goal: ${conversation.characterGoal} - Let this quietly guide what you steer the conversation toward, without stating it outright. If your last texts already went for it, leave it alone now.`,
		state &&
			`[Right now: ${state.name}]\n${state.description}\nLet this subtly affect your responses without constantly mentioning it.`
	]
		.filter(Boolean)
		.join('\n');
}

/**
 * The goal a new one replaces, for the decision: shown as the current one, it
 * was picked again and again, and they kept pushing for the same thing.
 */
function usedGoal(conversation: Conversation, name: string): string {
	return conversation.characterGoal
		? `Used-up Goal: ${conversation.characterGoal} - ${name} has already gone for this. The new goal must be about something else entirely, or "none".`
		: '';
}

/** Your texts in a thread, a run of rows at a time (one send). */
function sendRuns(all: Message[]): Message[][] {
	const runs: Message[][] = [];
	let current: Message[] = [];
	for (const m of all) {
		if (m.role === 'user') current.push(m);
		else if (current.length > 0) {
			runs.push(current);
			current = [];
		}
	}
	if (current.length > 0) runs.push(current);
	return runs;
}

/** A prompt timeline as a transcript, as the reply prompt prints it (markers without a name). */
function transcriptOf(timeline: Message[], characterName: string, userName: string): string {
	return timeline
		.map((m) =>
			m.role === 'system' ? m.content : `${m.role === 'user' ? userName : (m.senderName ?? characterName)}: ${m.content}`
		)
		.join('\n\n');
}

/** A text's lines, each its own bubble (blank lines dropped). */
/** Cupid's time-specific line for a proactive text. */
function gapNote(minutes: number): string {
	const hours = minutes / 60;
	if (hours < 3) return 'The time gap is short: keep it casual and immediate, like you just thought of it.';
	if (hours < 12) return 'Several hours have passed: you can mention "earlier" or "this morning/afternoon" if it comes naturally.';
	if (hours < 24) return "It's been most of a day: you can acknowledge the gap if it fits.";
	return 'It\'s been over a day: you can mention "yesterday" or the time since if it feels natural.';
}

/**
 * One opener style from `text_openers.txt`, at random, in Cupid's format:
 * `Name | description | examples; … | instruction` per line, `#` for comments.
 */
async function randomOpener(): Promise<string> {
	const styles = (await readPrompt('text_openers'))
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith('#'))
		.map((line) => line.split('|').map((part) => part.trim()))
		.filter((parts) => parts.length >= 4);
	if (styles.length === 0) return 'Start with something interesting and engaging.';
	const [name, description, examples, instruction] = styles[Math.floor(Math.random() * styles.length)];
	const quoted = examples
		.split(';')
		.map((e) => e.trim())
		.filter(Boolean)
		.map((e) => `"${e}"`)
		.join(', ');
	return `${name} (${description}):\n- Examples: ${quoted}\n- ${instruction}`;
}

/** Fill a proactive prompt's `{{key}}`s; values go in through functions, so `$&` stays literal. */
function fillProactive(template: string, values: Record<string, string>): string {
	return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => (key in values ? values[key] : match)).trim();
}

function splitLines(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
}

export const textService = new TextService();
