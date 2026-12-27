import { db } from '../db';
import { characters, contacts, conversations, games, messages } from '../db/schema';
import type { Character, Conversation, Game, Message } from '../db/schema';
import { and, desc, eq, sql } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { readPrompt } from '../prompts';
import { activityLine, encounterService, NO_ENCOUNTER, type EncounterApproach } from './encounterService';
import { officeRole } from './officeCast';
import { peopleService } from './peopleService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { contactService } from './contactService';
import { worldInfoService, type WorldStateData } from './worldInfoService';
import { worldStateService } from './worldStateService';
import { personaService } from './personaService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { llmSettingsService } from './llmSettingsService';
import { callLlm } from './llmCallService';
import { generateChatCompletion, generateImpersonation, processConditionals } from '../llm';
import type { ImpersonateStyle, ItemContext, SceneActionType } from '$lib/types/chat';
import { emitMessage, emitTyping } from '../socket';
import { CHAT_MINUTES, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
import { getLocation, openThrough, placeAt } from '$lib/game/city';
import { travelMinutes } from '$lib/game/transport';
import { cityLifeLine } from '$lib/game/events';
import { MINUTES_PER_DAY, durationLabel, minutesUntilWake } from '$lib/game/clock';
import { assertCanTravel, moneyOnArrival } from './gameService';
import { spendTime, spendTimeAwake } from '$lib/game/needs';
import { canSleepTogetherAt, sleepQualityAt } from '$lib/game/homes';
import { profileBlock } from '$lib/game/profile';
import { lifeService } from './lifeService';
import { CHAT_CHARISMA_XP } from '$lib/game/training';
import { firstDateLine } from './matchScenario';
import { fillSituation, getSituation, situationIdOf } from '$lib/game/situations';

// You spot them / they come over to you
const INTRO_PROMPT_KEY = 'encounter_intro';
const APPROACH_INTRO_PROMPT_KEY = 'encounter_approach_intro';
const CALLED_INTRO_PROMPT_KEY = 'encounter_called_intro';
const PLANNED_INTRO_PROMPT_KEY = 'encounter_planned_intro';
/** A meetup at their own place: you arriving at their door */
const VISIT_INTRO_PROMPT_KEY = 'encounter_visit_intro';
const STAYED_INTRO_PROMPT_KEY = 'encounter_stayed_intro';
const SITUATION_INTRO_PROMPT_KEY = 'encounter_situation_intro';
/** In a situation nobody made a move, so either may speak first: the share where they do. */
const SITUATION_THEY_OPEN_CHANCE = 0.5;

export interface Scene {
	conversation: Conversation;
	game: Game;
	character: Character;
	/** True while you're still with them; false once you've left or time moved on. */
	isLive: boolean;
}

/** One row of the sidebar's encounter list. Time and place are null for encounters from before they were recorded. */
export interface EncounterListItem {
	conversationId: number;
	characterName: string;
	place: string | null;
	day: number | null;
	hour: number | null;
	minute: number | null;
	/** Null until it has ended and been summarised. */
	summary: string | null;
	/** Still going: Leave hasn't been pressed and the clock hasn't moved on. */
	isLive: boolean;
	/** You swapped numbers in this encounter. */
	gotNumber: boolean;
}

function cardData(character: Character): Record<string, any> {
	try {
		const parsed = JSON.parse(character.cardData);
		return parsed.data ?? parsed;
	} catch {
		return {};
	}
}

function randomChatMinutes(): number {
	return CHAT_MINUTES.min + Math.floor(Math.random() * (CHAT_MINUTES.max - CHAT_MINUTES.min + 1));
}

/**
 * Conversations with people you've run into. Ported from Tenants' scene flow:
 * the conversation, not the character, is the key; where and when it happens
 * lives in `conversations.scenario` and is rebuilt on every message so the
 * character always knows the current time.
 *
 * A scene is live while it's the game's `encounterConversationId`. Leaving, or
 * any action that moves the clock, clears that — the conversation is over and
 * stays only as a transcript.
 */
class SceneService {
	/**
	 * Where and when — the encounter's `{{scenario}}` — and what the character
	 * remembers of earlier encounters with you in this life, under "Earlier:".
	 */
	async buildScenario(
		game: Game,
		userId: number,
		userName: string,
		character: Pick<Character, 'id' | 'name'>,
		conversationId?: number
	): Promise<string> {
		const place = getLocation(game.locationId);
		// Where it began: after going somewhere together, that's not here
		const [began] = conversationId
			? await db
					.select({ locationId: conversations.encounterLocationId })
					.from(conversations)
					.where(eq(conversations.id, conversationId))
					.limit(1)
			: [];
		const moved = !!began?.locationId && began.locationId !== game.locationId;
		// Nobody made a move: the place put them side by side (situations.ts)
		const situationId = situationIdOf(game.encounterApproach);
		const situation = situationId ? getSituation(situationId) : null;
		// Who made the move, and what you were doing when it happened (ate, arrived,
		// finished a shift…): the narrator, the character and the World panel use it.
		const meeting = moved
			? `${userName} and ${character.name} met at ${getLocation(began.locationId!).name} and came to ${place.name} together, in the city of ${game.cityName}.`
			: game.encounterApproach === 'stayed'
				? `${character.name} spent the night ${place.isPrivateRoom ? `with ${userName} at` : `at ${userName}'s place,`} ${place.name}, in the city of ${game.cityName}, and they've just woken up.`
				: game.encounterApproach === 'called'
				? `${userName} asked ${character.name} to come and meet them at ${place.name}, in the city of ${game.cityName}, and ${character.name} has just arrived.`
				: game.encounterApproach === 'planned' && place.ownerCharacterId === character.id
				? `${character.name} invited ${userName} over by text, to ${character.name}'s own place, ${place.name}, in the city of ${game.cityName}. ${userName} has just arrived at the door.`
				: game.encounterApproach === 'planned'
				? `${userName} and ${character.name} arranged by text to meet at ${place.name}, in the city of ${game.cityName}. ` +
					(game.encounterActivity === 'arrived'
						? `${character.name} got there first and has been waiting; ${userName} has just arrived.`
						: `${userName} got there first; ${character.name} has just arrived.`)
				: situation?.arranged
				? `${userName} and ${character.name} are at ${place.name}, in the city of ${game.cityName}. ${fillSituation(situation.line, { user: userName, char: character.name })}`
				: situation
				? `${userName} and ${character.name} are both at ${place.name}, in the city of ${game.cityName}, and neither came looking for the other. ` +
					fillSituation(situation.line, { user: userName, char: character.name }) +
					` Whatever gets said comes out of that moment, not because either of them set out to talk to the other.`
				: game.encounterApproach === 'character'
				? `${character.name} came over to ${userName} at ${place.name}, in the city of ${game.cityName}.`
				: `${userName} has run into ${character.name} at ${place.name}, in the city of ${game.cityName}.`;
		const lines = [
			[
				meeting,
				`It is ${weekdayLabel(game.day)} ${phaseAt(game.hour).label.toLowerCase()}, ${timeLabel(game.hour, game.minute)}.`,
				place.description,
				placeAt(place, game.hour),
				cityLifeLine(game.id, game.locationId, game.day, game.hour),
				// What you were doing when you met belongs to the first place; a
				// situation already says what you're both doing
				moved || situation ? '' : activityLine(game.encounterActivity, userName)
			]
				.filter(Boolean)
				.join(' ')
		];

		// Cards are often written as if {{user}} were already a friend, partner or
		// colleague, and the chat prompt names the player outright. The first
		// encounter in a life has to override all of that: they've never met.
		if (!(await encounterService.hasMet(game.id, character.id, conversationId))) {
			lines.push(
				'',
				((await officeRole(game.id, character.id))
					? `${character.name} and ${userName} know each other's names from the office, but this is the first time they've properly talked: nothing personal has ever passed between them. `
					: `This is the first time ${character.name} and ${userName} have met: they are strangers. ` +
						`${character.name} doesn't know ${userName}, and doesn't know their name unless ${userName} says it. `) +
					`Anything in ${character.name}'s own background that describes a history or relationship with ` +
					`${userName} does not apply here. ` +
					`${character.name} has no history with ${userName} and no crush on them yet, so they don't open as if ` +
					`already smitten or with pet names like "handsome" out of nowhere. How they come across is their own ` +
					`personality: a flirty or forward ${character.name} can flirt, tease and show interest from early on if ` +
					`${userName} catches their eye; a reserved one keeps to themselves. Any attraction grows out of this conversation.`
			);
		}

		// Matched on the dating app and meeting for the first time: a first date
		const firstDate = await firstDateLine(game, character, userName, conversationId);
		if (firstDate) lines.push('', firstDate);

		// Your life as it shows: home, job, skills (profile.ts)
		const profile = profileBlock(game, userName);
		if (profile) lines.push('', profile);
		// Coworkers, regulars, how close you are, a favour asked (peopleService)
		const people = await peopleService.scenarioLines(game, character, userName, { locationId: began?.locationId ?? game.locationId, conversationId });
		if (people.length > 0) lines.push('', ...people);
		// The season, a roommate, a party of yours (goals: homeLifeService)
		lines.push('', ...(await (await import('./homeLifeService')).homeLifeService.scenarioLines(game, character, userName)));

		const recall = await memoryService.recallFor(game.id, character.id, userId, conversationId);
		if (recall.length > 0) {
			lines.push('', 'Earlier:', ...recall);
		}
		return lines.join('\n');
	}

	/** A scene by its conversation, if it belongs to this user and a life. */
	async get(conversationId: number, userId: number): Promise<Scene | null> {
		const [conversation] = await db
			.select()
			.from(conversations)
			.where(and(eq(conversations.id, conversationId), eq(conversations.userId, userId)))
			.limit(1);
		if (!conversation?.gameId) return null;

		const [game] = await db.select().from(games).where(eq(games.id, conversation.gameId)).limit(1);
		const [character] = await db
			.select()
			.from(characters)
			.where(eq(characters.id, conversation.characterId))
			.limit(1);
		if (!game || !character) return null;

		return { conversation, game, character, isLive: game.encounterConversationId === conversation.id };
	}

	/**
	 * Every encounter in the active life, newest first: the left sidebar's list
	 * (as Tenants' sidebar lists the house's scenes). Leaves out ones you walked
	 * away from without saying anything — only the narrator (and maybe their
	 * opener) — unless it's the live one, since that's where you are.
	 */
	async listEncounters(userId: number): Promise<{ day: number | null; encounters: EncounterListItem[] }> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.userId, userId), eq(games.isActive, true)))
			.limit(1);
		if (!game) return { day: null, encounters: [] };

		const rows = await db
			.select({
				id: conversations.id,
				characterName: characters.name,
				locationId: conversations.encounterLocationId,
				day: conversations.encounterDay,
				hour: conversations.encounterHour,
				minute: conversations.encounterMinute,
				summary: conversations.summary,
				contactId: contacts.id,
				said: sql<number>`(select count(*) from ${messages} where ${messages.conversationId} = ${conversations.id} and ${messages.role} = 'user')`
			})
			.from(conversations)
			.innerJoin(characters, eq(conversations.characterId, characters.id))
			.leftJoin(contacts, eq(contacts.conversationId, conversations.id))
			.where(and(eq(conversations.gameId, game.id), eq(conversations.isTextThread, false)))
			.orderBy(
				desc(conversations.encounterDay),
				desc(conversations.encounterHour),
				desc(conversations.encounterMinute),
				desc(conversations.id)
			);

		const encounters = rows
			.filter((r) => Number(r.said) > 0 || r.id === game.encounterConversationId)
			.map((r) => ({
				conversationId: r.id,
				characterName: r.characterName,
				place: r.locationId ? getLocation(r.locationId).name : null,
				day: r.day,
				hour: r.hour,
				minute: r.minute,
				summary: r.summary,
				isLive: r.id === game.encounterConversationId,
				gotNumber: r.contactId !== null
			}));
		// The life's day, so the sidebar can say which day is today
		return { day: game.day, encounters };
	}

	async getMessages(conversationId: number): Promise<Message[]> {
		return db
			.select()
			.from(messages)
			.where(eq(messages.conversationId, conversationId))
			.orderBy(messages.createdAt);
	}

	/**
	 * Choose to talk to whoever you've run into. Takes no time by itself. If
	 * you've already engaged (and come back to the city without leaving), this
	 * returns the same conversation rather than starting another.
	 */
	async engage(gameId: number, userId: number): Promise<{ conversationId: number; problems: string[] } | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game) return null;
		if (game.encounterCharacterId === null) {
			throw new GameActionError("There's nobody here to talk to", 409);
		}
		if (game.encounterConversationId !== null) return { conversationId: game.encounterConversationId, problems: [] };

		const [character] = await db
			.select()
			.from(characters)
			.where(and(eq(characters.id, game.encounterCharacterId), eq(characters.userId, userId)))
			.limit(1);
		if (!character) {
			throw new GameActionError("There's nobody here to talk to", 409);
		}

		const userInfo = await personaService.getActiveUserInfo(userId);

		// Your latest texts with them, remembered before you meet: a thread is
		// otherwise summarised only after a clock-moving action, and Engage isn't
		// one. Without this, what you just texted wouldn't be in their "Earlier:".
		let textsForgotten = false;
		try {
			await memoryService.summariseThread(game.id, character.id, userId, userInfo.name);
		} catch (error) {
			console.error(`Failed to summarise texts with ${character.name} before engaging:`, error);
			textsForgotten = true;
		}

		const scenario = await this.buildScenario(game, userId, userInfo.name, character);

		const [conversation] = await db
			.insert(conversations)
			.values({
				userId,
				characterId: character.id,
				gameId: game.id,
				// Not the character's library chat — see `conversations.gameId`.
				isActive: false,
				scenario,
				// Where and when it began: what its memory will be dated and placed by
				encounterLocationId: game.locationId,
				encounterDay: game.day,
				encounterHour: game.hour,
				encounterMinute: game.minute
			})
			.returning();

		await db
			.update(games)
			.set({ encounterConversationId: conversation.id, updatedAt: new Date() })
			.where(eq(games.id, game.id));

		// They came over, or came to meet you: either way they open. In a situation
		// nobody made a move, so it's either of you.
		const approach = game.encounterApproach ?? 'player';
		const theyApproach = situationIdOf(approach)
			? Math.random() < SITUATION_THEY_OPEN_CHANCE
			: approach !== 'player';
		// What failed on the way in (intro, opener), for the scene page to say once:
		// a missing opener otherwise just looks like they're taking their time.
		const problems: string[] = [];
		if (textsForgotten) problems.push(`Your latest texts with ${character.name} couldn't be summarised, so they won't remember them here`);
		const reason = (error: unknown) => (error instanceof Error ? error.message : 'unknown error');

		// The narrator sets the scene. If you spotted them, you speak first; if they
		// came over to you, they do. If narration fails the scene still opens — it
		// just starts without an introduction.
		try {
			const visit = approach === 'planned' && getLocation(game.locationId).ownerCharacterId === character.id;
			const intro = await this.narrateIntro(userId, character, userInfo, scenario, visit ? 'visit' : approach);
			if (intro) {
				await db.insert(messages).values({
					conversationId: conversation.id,
					role: 'narrator',
					content: intro,
					senderName: 'Narrator'
				});
			}
		} catch (error) {
			console.error('Failed to narrate encounter intro:', error);
			problems.push(`The narrator couldn't set the scene (${reason(error)}).`);
		}

		// They came over to you, so they open. Takes no time — like the intro, it's
		// part of how the scene starts. If it fails, you simply speak first.
		if (theyApproach) {
			try {
				const settings = await llmSettingsService.getUserSettings(userId);
				const history = await this.getMessages(conversation.id);
				const opener = await generateChatCompletion(history, character, settings, 'chat', scenario);
				await db.insert(messages).values({
					conversationId: conversation.id,
					role: 'assistant',
					content: opener.content,
					senderName: character.name,
					senderAvatar: character.thumbnailData || character.imageData,
					reasoning: opener.reasoning
				});
			} catch (error) {
				console.error(`Failed to write ${character.name}'s opening line:`, error);
				problems.push(`${character.name}'s opening line failed (${reason(error)}). You speak first.`);
			}
		}

		return { conversationId: conversation.id, problems };
	}

	private async narrateIntro(
		userId: number,
		character: Character,
		userInfo: { name: string; description: string | null },
		scenario: string,
		/** 'visit': a meetup at their own place */
		approach: EncounterApproach | 'visit'
	): Promise<string> {
		const card = cardData(character);
		const template = await readPrompt(
			approach === 'visit'
				? VISIT_INTRO_PROMPT_KEY
				: approach === 'stayed'
				? STAYED_INTRO_PROMPT_KEY
				: situationIdOf(approach)
				? SITUATION_INTRO_PROMPT_KEY
				: approach === 'called'
					? CALLED_INTRO_PROMPT_KEY
					: approach === 'planned'
					? PLANNED_INTRO_PROMPT_KEY
					: approach === 'character'
						? APPROACH_INTRO_PROMPT_KEY
						: INTRO_PROMPT_KEY
		);
		const prompt = template
			.replace(/\{\{scenario\}\}/g, scenario)
			.replace(/\{\{description\}\}/g, character.description || card.description || '')
			.replace(/\{\{user_description\}\}/g, userInfo.description || '')
			.replace(/\{\{char\}\}/g, character.name)
			.replace(/\{\{user\}\}/g, userInfo.name);

		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'encounter-intro',
			logCharacterName: 'Narrator',
			logUserName: userInfo.name
		});
		return result.content.trim().replace(/^Narrator\s*:\s*/i, '');
	}

	/**
	 * Say something. Moves the clock CHAT_MINUTES, rebuilds the scenario for the
	 * new time, then the character answers. `newContact` is true when that answer
	 * swapped numbers with you (see contactService).
	 */
	async send(
		conversationId: number,
		userId: number,
		text: string
	): Promise<{ messages: Message[]; game: Game; newContact: boolean } | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const { game, character } = scene;

		// Defaults until the user saves their own, same as llmService.
		const settings = await llmSettingsService.getUserSettings(userId);

		const userInfo = await personaService.getActiveUserInfo(userId);

		// An empty send (the Generate button) says nothing: the character goes on.
		// It still takes the time a line does: the conversation moves forward.
		if (text) {
			const [userMessage] = await db
				.insert(messages)
				.values({
					conversationId,
					role: 'user',
					content: text,
					senderName: userInfo.name,
					senderAvatar: userInfo.avatarData
				})
				.returning();
			emitMessage(conversationId, userMessage);
		}

		// Talking takes time. The reply is generated at the new time, so the
		// character sees the clock it's actually answering at.
		// Needs move with the clock, but you don't pass out mid-conversation:
		// fatigue stops at the limit and the next action outside the chat does it.
		const next = spendTimeAwake(game, randomChatMinutes());
		const [updatedGame] = await db
			.update(games)
			.set({
				day: next.day,
				hour: next.hour,
				minute: next.minute,
				hunger: next.hunger,
				fatigue: next.fatigue,
				// Talking to people builds charisma (only lines you actually say)
				...(text ? { skills: (await lifeService.gainSkill(game, 'charisma', CHAT_CHARISMA_XP)).skills } : {}),
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();

		const scenario = await this.buildScenario(updatedGame, userId, userInfo.name, character, conversationId);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversationId));

		const history = await this.getMessages(conversationId);

		// Until you have their number, the reply is told how swapping works and to
		// tag the one where it happens. Only for this reply, never stored in the
		// scenario: impersonate, the World panel and rerolls don't need it.
		const hadNumber = (await contactService.get(game.id, character.id)) !== null;
		// Someone you've blocked isn't told how swapping works: it can't happen
		const canSwap = !hadNumber && !(await contactService.isBlocked(game.id, character.id));
		const replyScenario = !canSwap
			? scenario
			: `${scenario}\n\n${await contactService.rule(character.name, userInfo.name)}`;

		emitTyping(conversationId, true);
		let reply: { content: string; reasoning: string | null };
		try {
			reply = await generateChatCompletion(history, character, settings, 'chat', replyScenario);
		} catch (error) {
			// Your line stays (as in the library chat); say why there's no answer.
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`${character.name} couldn't answer: ${reason}`, 502);
		} finally {
			emitTyping(conversationId, false);
		}

		// Stripped whether or not it counts: the tag is never part of what they said.
		const { content, swapped } = contactService.takeTag(reply.content);
		const newContact = swapped && canSwap;
		if (newContact) await contactService.add(updatedGame, character.id, conversationId);

		const [assistantMessage] = await db
			.insert(messages)
			.values({
				conversationId,
				role: 'assistant',
				content,
				senderName: character.name,
				senderAvatar: character.thumbnailData || character.imageData,
				reasoning: reply.reasoning
			})
			.returning();
		emitMessage(conversationId, assistantMessage);

		// The swap as a line in the chat (Cupid-AI's system messages): shown as a
		// notice, and in every transcript as it is, so they know it happened.
		if (newContact) {
			const [notice] = await db
				.insert(messages)
				.values({ conversationId, role: 'system', content: `[${userInfo.name} and ${character.name} swapped numbers]` })
				.returning();
			emitMessage(conversationId, notice);
		}

		return { messages: await this.getMessages(conversationId), game: updatedGame, newContact };
	}

	/**
	 * Write your next line for you, in a tone. Takes no time and sends nothing:
	 * the text goes into the input for you to edit or discard. Uses the
	 * encounter's scenario, so it knows the place, the time and what you remember.
	 */
	async impersonate(conversationId: number, userId: number, style: ImpersonateStyle): Promise<string | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const settings = await llmSettingsService.getUserSettings(userId);
		const history = await this.getMessages(conversationId);
		try {
			// What the World panel says about them and you, for the tones that use {{world}}
			const world = worldInfoService.formatForPrompt(
				await worldInfoService.getWorldState(conversationId),
				(await personaService.getActiveUserInfo(userId)).name
			);
			return await generateImpersonation(history, scene.character, settings, style, scene.conversation.scenario, world);
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`Couldn't write your line: ${reason}`, 502);
		}
	}

	/**
	 * A scene action (ported from Tenants): the narrator looks at them, at the
	 * place, explores it, narrates what's going on, or looks at one thing someone
	 * is wearing (`look_item`, from the World panel). Saved as a narrator message.
	 * Takes no time, like the intro. Content LLM, `action_<type>.txt`, with the
	 * scenario and the World panel's state when there is one.
	 */
	async sceneAction(
		conversationId: number,
		userId: number,
		type: SceneActionType,
		item?: ItemContext
	): Promise<Message | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		if (type === 'look_item' && !item) {
			throw new GameActionError('Nothing to look at', 400);
		}

		return this.narrate(scene, userId, `action_${type}`, `action-${type}`, {
			item_owner: item?.owner ?? '',
			item_name: item?.itemName ?? '',
			item_description: item?.itemDescription ?? ''
		});
	}

	/**
	 * Go somewhere else in the city together, from a live encounter: you agreed
	 * on it in the chat, so they come along. Costs the same as travelling alone
	 * (travelMinutes, judged on arrival), the encounter goes on at the new place,
	 * and the narrator describes the way over and the arrival. Needs move, but
	 * as in the chat you don't pass out mid-conversation. Nobody new turns up:
	 * you're with someone.
	 */
	async moveTogether(
		conversationId: number,
		userId: number,
		locationId: string
	): Promise<{ game: Game; message: Message | null; problems: string[] } | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const { game, character } = scene;
		assertCanTravel(game, locationId);
		const from = getLocation(game.locationId);

		// Awake the whole way: not spendTime, whose pass-out would send you home
		const minutes = travelMinutes(game);
		const [updatedGame] = await db
			.update(games)
			.set({ locationId, money: moneyOnArrival(game, locationId), ...spendTimeAwake(game, minutes), updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();

		const userInfo = await personaService.getActiveUserInfo(userId);
		const scenario = await this.buildScenario(updatedGame, userId, userInfo.name, character, conversationId);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversationId));

		// The move has happened either way; a failed narration is said, not fatal
		const problems: string[] = [];
		let message: Message | null = null;
		try {
			message = await this.narrate(
				{ ...scene, game: updatedGame, conversation: { ...scene.conversation, scenario } },
				userId,
				'action_move',
				'action-move',
				{ from: from.name, to: getLocation(locationId).name }
			);
		} catch (error) {
			problems.push(error instanceof Error ? error.message : 'The narrator failed');
		}
		return { game: updatedGame, message, problems };
	}

	/**
	 * Let time pass together where you are (`minutes`, up to a day): the
	 * encounter goes on afterwards. Like going somewhere together, needs move
	 * awake with no pass-out and nothing rolls; the place must stay open the
	 * whole time. The narrator (`action_pass_time`) covers the time between.
	 */
	async passTime(
		conversationId: number,
		userId: number,
		minutes: number
	): Promise<{ game: Game; message: Message | null; problems: string[] } | null> {
		if (!Number.isInteger(minutes) || minutes <= 0 || minutes > MINUTES_PER_DAY) {
			throw new GameActionError('How long?', 400);
		}
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const { game } = scene;
		const place = getLocation(game.locationId);
		if (!openThrough(place, game.hour, game.minute, minutes)) {
			throw new GameActionError(`${place.name} would close before then`, 409);
		}

		const [updatedGame] = await db
			.update(games)
			.set({ ...spendTimeAwake(game, minutes), updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();

		const userInfo = await personaService.getActiveUserInfo(userId);
		const scenario = await this.buildScenario(updatedGame, userId, userInfo.name, scene.character, conversationId);
		await db.update(conversations).set({ scenario }).where(eq(conversations.id, conversationId));

		// The time has passed either way; a failed narration is said, not fatal
		const problems: string[] = [];
		let message: Message | null = null;
		try {
			message = await this.narrate(
				{ ...scene, game: updatedGame, conversation: { ...scene.conversation, scenario } },
				userId,
				'action_pass_time',
				'action-pass-time',
				{ duration: durationLabel(minutes) }
			);
		} catch (error) {
			problems.push(error instanceof Error ? error.message : 'The narrator failed');
		}
		return { game: updatedGame, message, problems };
	}

	/**
	 * Sleep with the person you're with, at home or in a room with a bed, until the next
	 * `wakeHour`: sleep as `gameService.sleep` does (on the hour, needs asleep).
	 * Last night's encounter ends and they're your encounter again in the
	 * morning, 'stayed': engaging opens a new scene that starts with waking up
	 * (`encounter_stayed_intro`). Last night is summarised before this returns,
	 * so the morning remembers it.
	 */
	async sleepTogether(
		conversationId: number,
		userId: number,
		wakeHour: number
	): Promise<{ game: Game; minutes: number } | null> {
		if (!Number.isInteger(wakeHour) || wakeHour < 0 || wakeHour > 23) {
			throw new GameActionError('Wake-up time must be a whole hour, 0-23', 400);
		}
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const { game, character } = scene;
		if (!canSleepTogetherAt(game.locationId, game.homeId)) {
			throw new GameActionError('You can only sleep at home or in a room with a bed', 400);
		}

		// You wake on the hour, so a night from 22:40 is 9 hours 20 minutes
		const minutes = minutesUntilWake(game.hour, game.minute, wakeHour);
		const [updatedGame] = await db
			.update(games)
			.set({
				...spendTime(game, minutes, 'asleep', sleepQualityAt(game.locationId, game.homeId)).set,
				encounterCharacterId: character.id,
				encounterApproach: 'stayed',
				encounterActivity: null,
				encounterConversationId: null,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		// Awaited (unlike other ends): the morning's scene recalls last night
		try {
			await memoryService.summariseEndedNow(game.id, userId);
		} catch (error) {
			console.error('Failed to summarise the night before:', error);
		}
		// A meetup they've given up on by now: they text you about it (in the background)
		textService.missedMeetups(game.id, userId);
		return { game: await lifeService.catchUp(updatedGame, userId), minutes };
	}

	/**
	 * A narrator message from a prompt (`data/prompts/<promptKey>.txt`) on the
	 * Content LLM, saved and emitted. Variables: char, user, description,
	 * scenario, world, writing_style, history, plus `extra`.
	 */
	private async narrate(
		scene: Scene,
		userId: number,
		promptKey: string,
		logType: string,
		extra: Record<string, string>
	): Promise<Message> {
		const conversationId = scene.conversation.id;
		const { character } = scene;
		const card = cardData(character);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const world = worldInfoService.formatForPrompt(await worldInfoService.getWorldState(conversationId), userInfo.name);
		const history = (await this.getMessages(conversationId))
			.map((m) => {
				// Notices (a number swap) read as they are
				if (m.role === 'system') return m.content;
				const who =
					m.role === 'user' ? userInfo.name : m.role === 'narrator' ? 'Narrator' : (m.senderName ?? character.name);
				return `${who}: ${m.content}`;
			})
			.join('\n\n');
		let writingStyle = '';
		try {
			writingStyle = await readPrompt('writing_style');
		} catch {
			// No guide is fine: the prompt still reads
		}

		// Every value through a function, so `$&` in a card or a message stays
		// literal. Names last, so {{char}}/{{user}} inside a card's description are
		// filled too.
		const values: Record<string, string> = {
			description: character.description || card.description || '',
			scenario: scene.conversation.scenario ?? '',
			world,
			writing_style: writingStyle,
			...extra,
			char: character.name,
			user: userInfo.name
		};
		let prompt = processConditionals(await readPrompt(promptKey), values);
		for (const [name, value] of Object.entries(values)) {
			prompt = prompt.replaceAll(`{{${name}}}`, () => value);
		}
		// Last: what people said may itself contain {{…}}
		prompt = prompt.replaceAll('{{history}}', () => history);

		emitTyping(conversationId, true);
		let content: string;
		try {
			const settings = await contentLlmSettingsService.getUserSettings(userId);
			const result = await callLlm({
				messages: [{ role: 'user', content: prompt.trim() }],
				settings,
				logType,
				logCharacterName: 'Narrator',
				logUserName: userInfo.name
			});
			content = result.content.trim().replace(/^Narrator\s*:\s*/i, '');
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`The narrator couldn't describe it: ${reason}`, 502);
		} finally {
			emitTyping(conversationId, false);
		}
		if (!content) throw new GameActionError('The narrator had nothing to say', 502);

		const [message] = await db
			.insert(messages)
			.values({ conversationId, role: 'narrator', content, senderName: 'Narrator' })
			.returning();
		emitMessage(conversationId, message);
		return message;
	}

	/** The World panel's stored state, or undefined if the conversation isn't yours. */
	async getWorld(conversationId: number, userId: number): Promise<WorldStateData | null | undefined> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return undefined;
		return worldInfoService.getWorldState(conversationId);
	}

	/**
	 * Write the World panel's state afresh from the conversation so far (the last
	 * 20 messages, as in Tenants), with the previous state as the baseline. Takes
	 * no time. Only while the encounter is live: an ended one can't change.
	 */
	async refreshWorld(conversationId: number, userId: number): Promise<WorldStateData | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) {
			throw new GameActionError('This conversation is over', 409);
		}
		const userInfo = await personaService.getActiveUserInfo(userId);
		const { character } = scene;
		const history = (await this.getMessages(conversationId))
			.slice(-20)
			.map((m) => {
				// Notices (a number swap) read as they are
				if (m.role === 'system') return m.content;
				const who =
					m.role === 'user' ? userInfo.name : m.role === 'narrator' ? 'Narrator' : (m.senderName ?? character.name);
				return `${who}: ${m.content}`;
			})
			.join('\n\n');

		let state: WorldStateData;
		try {
			state = await worldStateService.generate({
				userId,
				characterName: character.name,
				characterDescription: character.description || cardData(character).description || '',
				userName: userInfo.name,
				scenario: scene.conversation.scenario ?? '',
				history,
				previousState: await worldInfoService.getWorldState(conversationId)
			});
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`Couldn't update the World panel: ${reason}`, 502);
		}
		await worldInfoService.updateWorldState(conversationId, state);
		return state;
	}

	/** Walk away. Ends the encounter; takes no time. */
	async leave(conversationId: number, userId: number): Promise<Game | null> {
		const scene = await this.get(conversationId, userId);
		if (!scene) return null;
		if (!scene.isLive) return scene.game;

		const [updated] = await db
			.update(games)
			.set({ ...NO_ENCOUNTER, updatedAt: new Date() })
			.where(eq(games.id, scene.game.id))
			.returning();
		// It's over, so it can be remembered
		memoryService.summariseEnded(scene.game.id, userId);
		return updated;
	}
}

export const sceneService = new SceneService();
