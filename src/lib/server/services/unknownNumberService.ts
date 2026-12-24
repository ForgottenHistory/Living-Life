import { db } from '../db';
import { blockedContacts, characters, contacts, conversations, games, messages, unknownTexts, unknownThreads } from '../db/schema';
import type { Character, Game, Message, UnknownText, UnknownThread } from '../db/schema';
import { and, asc, desc, eq, gt, inArray, ne } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { contactService } from './contactService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { personaService } from './personaService';
import { llmSettingsService } from './llmSettingsService';
import { callLlm } from './llmCallService';
import { generateChatCompletion } from '../llm';
import { readPrompt } from '../prompts';
import { getSocketServer } from '../socket';
import { minutesBetween, phaseAt, TEXT_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
import { spendTimeAwake } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { skillLevel } from '$lib/game/skills';
import {
	FOLLOW_UP_HOURS,
	MAX_FOLLOW_UPS,
	SCAMS,
	SCAM_SENSE_LEVEL,
	UNKNOWN_KEPT_DAYS,
	WRONG_NUMBER_LOCATION_ID,
	WRONG_NUMBER_SAVE_AFTER,
	WRONG_NUMBER_SHARE,
	fakeNumber,
	getScam,
	skimAmount,
	type Scam,
	type ScamAsk,
	type UnknownListItem,
	type UnknownState
} from '$lib/game/unknownNumbers';

const TEXT_PROMPT_KEY = 'text_system';

type Moment = { day: number; hour: number; minute: number };

/** What the phone's unknown thread shows. */
export interface UnknownThreadView {
	id: number;
	number: string;
	state: UnknownState;
	/** A scammer's ask on the table: how much, and what for. */
	asking: { amount: number; pretext: string } | null;
	/** From SCAM_SENSE_LEVEL logic, a hunch about who this is. */
	hunch: string | null;
	texts: UnknownText[];
	game: Moment & { money: number };
	/** You're talking to someone in person: no texting. */
	inEncounter: boolean;
}

function splitLines(text: string): string[] {
	return text
		.split('\n')
		.map((line) => line.trim().replace(/^["“]|["”]$/g, ''))
		.filter(Boolean);
}

function pick<T>(list: T[]): T {
	return list[Math.floor(Math.random() * list.length)];
}

function nowLine(game: Moment): string {
	return `${weekdayLabel(game.day)} ${phaseAt(game.hour).label.toLowerCase()}, ${timeLabel(game.hour, game.minute)}`;
}

/**
 * Texts from numbers you don't have (unknownNumbers.ts): `users.strangerTextShare`
 * percent of the texts out of the blue, paced by textPacing.ts.
 *
 * - **A wrong number**: a library character you haven't met, texting someone
 *   in their own life (`text_wrong_number.txt`). Reply and they find out;
 *   they answer in their own voice on `text_system` with the wrong-number
 *   note (`text_wrong_number_reply.txt`). After WRONG_NUMBER_SAVE_AFTER
 *   replies of yours they go in your phone (`WRONG_NUMBER_LOCATION_ID`), the
 *   texts move into a normal thread, and from then on they're like anyone
 *   you've met.
 * - **A scammer** (SCAMS): a templated opener, then the chat model playing the
 *   con (`unknown_scam.txt`, a templated line without it). Once you've
 *   replied `askAfter` times they ask for money; Pay hands it over, and they
 *   come back for the next ask until they've had them all and the number
 *   goes dead. Some "fees" go through a link that skims your card the next
 *   day (the `unknown-numbers` catch-up). Block ends it.
 *
 * Like out-of-the-blue texts: in the background after an action, costing no
 * time; replying takes TEXT_MINUTES like any text, and not during a live
 * encounter.
 */
class UnknownNumberService {
	/** After an action: scammers left on read may nudge. Fire and forget. */
	nudgeLater(game: Game, userId: number): void {
		if (game.encounterConversationId !== null) return;
		this.nudge(game, userId).catch((error) => console.error('📵 Unknown number nudge failed:', error));
	}

	/**
	 * A stranger texts now: a wrong number or a scam. When it's due is
	 * `gameService.maybeTextFirst`'s call (textPacing.ts). False when nobody
	 * can (nobody left to get the wrong number and a con already on).
	 */
	async textNow(game: Game, userId: number): Promise<boolean> {
		if (game.encounterConversationId !== null) return false;
		const stranger = await this.wrongNumberCandidate(game, userId);
		// One con at a time: a scammer still working on you keeps the line busy
		const conning = await db
			.select({ id: unknownThreads.id })
			.from(unknownThreads)
			.where(and(eq(unknownThreads.gameId, game.id), eq(unknownThreads.kind, 'scam'), eq(unknownThreads.state, 'open')))
			.limit(1);
		const scams = SCAMS.filter((s) => !s.when || s.when(game));
		const canScam = conning.length === 0 && scams.length > 0;
		if (stranger && (!canScam || Math.random() < WRONG_NUMBER_SHARE)) {
			await this.startWrongNumber(game, userId, stranger);
		} else if (canScam) {
			await this.startScam(game, userId, pick(scams));
		} else {
			return false;
		}
		return true;
	}

	/** Someone in the library you haven't met in this life and isn't texting you already. */
	private async wrongNumberCandidate(game: Game, userId: number): Promise<Character | null> {
		const library = await db.select().from(characters).where(eq(characters.userId, userId));
		if (library.length === 0) return null;
		const exclude = new Set<number>();
		for (const row of await db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id))) exclude.add(row.id);
		for (const row of await db.select({ id: blockedContacts.characterId }).from(blockedContacts).where(eq(blockedContacts.gameId, game.id))) exclude.add(row.id);
		for (const row of await db.select({ id: conversations.characterId }).from(conversations).where(eq(conversations.gameId, game.id))) exclude.add(row.id);
		for (const row of await db
			.select({ id: unknownThreads.characterId })
			.from(unknownThreads)
			.where(eq(unknownThreads.gameId, game.id))) {
			if (row.id !== null) exclude.add(row.id);
		}
		if (game.encounterCharacterId !== null) exclude.add(game.encounterCharacterId);
		const pool = library.filter((c) => !exclude.has(c.id));
		return pool.length > 0 ? pick(pool) : null;
	}

	private async insertTexts(threadId: number, role: 'user' | 'assistant' | 'system', lines: string[], at: Moment): Promise<void> {
		if (lines.length === 0) return;
		await db
			.insert(unknownTexts)
			.values(lines.map((content) => ({ threadId, role, content, sentDay: at.day, sentHour: at.hour, sentMinute: at.minute })));
	}

	private announce(userId: number, thread: { id: number; number: string }): void {
		getSocketServer()?.to(`user-${userId}`).emit('text-received', { unknownId: thread.id, name: thread.number });
	}

	/** A wrong number from `character`: their text to someone else, in their voice. */
	private async startWrongNumber(game: Game, userId: number, character: Character): Promise<void> {
		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const note = (await readPrompt('text_wrong_number'))
			.trim()
			.replaceAll('{{char}}', () => character.name)
			.replaceAll('{{user}}', () => userInfo.name);
		const scenario = [
			`${character.name} is texting, in the city of ${game.cityName}. It is now ${nowLine(game)}.`,
			`Where ${character.name} is and what they're doing right now is up to ${character.name}: something that fits the time of day and who they are.`,
			'',
			note
		].join('\n');
		const reply = await generateChatCompletion([], character, settings, 'text', scenario, TEXT_PROMPT_KEY);
		let lines = splitLines(reply.content);
		let intended: string | null = null;
		const to = lines[0]?.match(/^to:\s*(.+)$/i);
		if (to) {
			intended = to[1].trim();
			lines = lines.slice(1);
		}
		if (lines.length === 0) return;
		const [thread] = await db
			.insert(unknownThreads)
			.values({
				gameId: game.id,
				kind: 'wrong_number',
				characterId: character.id,
				number: fakeNumber(),
				intended,
				day: game.day,
				hour: game.hour,
				minute: game.minute
			})
			.returning();
		await this.insertTexts(thread.id, 'assistant', lines, game);
		console.log(`📵 ${character.name} texted the wrong number (meant for ${intended ?? 'someone'})`);
		this.announce(userId, thread);
	}

	/** A scammer's opening text (and, if the opener is the ask, the request). */
	private async startScam(game: Game, userId: number, scam: Scam): Promise<void> {
		const ask = scam.askAfter === 0 ? scam.asks[0] : null;
		const [thread] = await db
			.insert(unknownThreads)
			.values({
				gameId: game.id,
				kind: 'scam',
				scamId: scam.id,
				number: fakeNumber(),
				asking: ask?.amount ?? null,
				askPretext: ask?.pretext ?? null,
				day: game.day,
				hour: game.hour,
				minute: game.minute
			})
			.returning();
		await this.insertTexts(thread.id, 'assistant', splitLines(scam.opener.replaceAll('{city}', game.cityName)), game);
		if (ask) await this.insertTexts(thread.id, 'system', [`Asked for ${formatMoney(ask.amount)}`], game);
		console.log(`📵 Scam text: ${scam.id}`);
		this.announce(userId, thread);
	}

	/**
	 * Scammers you've left on read nudge again after FOLLOW_UP_HOURS (up to
	 * MAX_FOLLOW_UPS), then go quiet. Templated, no LLM. Wrong numbers don't:
	 * they didn't mean to text you.
	 */
	async nudge(game: Game, userId: number): Promise<void> {
		const open = await db
			.select()
			.from(unknownThreads)
			.where(and(eq(unknownThreads.gameId, game.id), eq(unknownThreads.kind, 'scam'), eq(unknownThreads.state, 'open')));
		for (const thread of open) {
			const [last] = await db
				.select()
				.from(unknownTexts)
				.where(and(eq(unknownTexts.threadId, thread.id), ne(unknownTexts.role, 'system')))
				.orderBy(desc(unknownTexts.id))
				.limit(1);
			if (!last || last.role !== 'assistant') continue;
			const since = minutesBetween({ day: last.sentDay, hour: last.sentHour, minute: last.sentMinute }, game);
			if (since < FOLLOW_UP_HOURS * 60) continue;
			const scam = getScam(thread.scamId);
			if (!scam || thread.followUps >= MAX_FOLLOW_UPS) {
				await db.update(unknownThreads).set({ state: 'quiet' }).where(eq(unknownThreads.id, thread.id));
				continue;
			}
			await db
				.update(unknownThreads)
				.set({ followUps: thread.followUps + 1 })
				.where(eq(unknownThreads.id, thread.id));
			await this.insertTexts(thread.id, 'assistant', [scam.nudges[thread.followUps % scam.nudges.length].replaceAll('{city}', game.cityName)], game);
			this.announce(userId, thread);
		}
	}

	/**
	 * The active life's unknown threads, newest activity first, for the phone's
	 * Messages. Blocked numbers and ones gone silent (UNKNOWN_KEPT_DAYS) are
	 * left out; their rows stay, so the same person doesn't get it wrong twice.
	 */
	async list(game: Pick<Game, 'id' | 'day'>): Promise<UnknownListItem[]> {
		const threads = await db.select().from(unknownThreads).where(and(eq(unknownThreads.gameId, game.id), ne(unknownThreads.state, 'blocked')));
		const items: { item: UnknownListItem; latest: number }[] = [];
		for (const thread of threads) {
			const [last] = await db
				.select()
				.from(unknownTexts)
				.where(and(eq(unknownTexts.threadId, thread.id), ne(unknownTexts.role, 'system')))
				.orderBy(desc(unknownTexts.id))
				.limit(1);
			if (game.day - (last?.sentDay ?? thread.day) > UNKNOWN_KEPT_DAYS) continue;
			const unread = await db
				.select({ id: unknownTexts.id })
				.from(unknownTexts)
				.where(and(eq(unknownTexts.threadId, thread.id), eq(unknownTexts.role, 'assistant'), gt(unknownTexts.id, thread.lastReadId)));
			items.push({
				item: {
					id: thread.id,
					number: thread.number,
					state: thread.state as UnknownState,
					lastText: last
						? { content: last.content, mine: last.role === 'user', day: last.sentDay, hour: last.sentHour, minute: last.sentMinute }
						: null,
					unread: unread.length
				},
				latest: last?.id ?? 0
			});
		}
		return items.sort((a, b) => b.latest - a.latest).map(({ item }) => item);
	}

	/** Your thread with an unknown number in the active life, or a 404. */
	private async find(userId: number, threadId: number): Promise<{ game: Game; thread: UnknownThread }> {
		const game = await (await import('./gameService')).gameService.getActiveGame(userId);
		if (!game) throw new GameActionError('No active life', 404);
		const [thread] = Number.isInteger(threadId)
			? await db
					.select()
					.from(unknownThreads)
					.where(and(eq(unknownThreads.id, threadId), eq(unknownThreads.gameId, game.id)))
					.limit(1)
			: [];
		if (!thread) throw new GameActionError('No such thread', 404);
		return { game, thread };
	}

	private async texts(threadId: number): Promise<UnknownText[]> {
		return db.select().from(unknownTexts).where(eq(unknownTexts.threadId, threadId)).orderBy(asc(unknownTexts.id));
	}

	/** The thread as the phone shows it, marked read. */
	async view(userId: number, threadId: number): Promise<UnknownThreadView> {
		const { game, thread } = await this.find(userId, threadId);
		return this.viewOf(game, thread);
	}

	private async viewOf(game: Game, thread: UnknownThread): Promise<UnknownThreadView> {
		const texts = await this.texts(thread.id);
		const lastId = texts.reduce((max, t) => Math.max(max, t.id), 0);
		if (lastId > thread.lastReadId) {
			await db.update(unknownThreads).set({ lastReadId: lastId }).where(eq(unknownThreads.id, thread.id));
		}
		const sharp = skillLevel(game.skills, 'logic') >= SCAM_SENSE_LEVEL;
		return {
			id: thread.id,
			number: thread.number,
			state: thread.state as UnknownState,
			asking: thread.state === 'open' && thread.asking !== null ? { amount: thread.asking, pretext: thread.askPretext ?? '' } : null,
			hunch: sharp ? (thread.kind === 'scam' ? 'Something about this feels off.' : 'Seems like an honest mistake.') : null,
			texts,
			game: { day: game.day, hour: game.hour, minute: game.minute, money: game.money },
			inEncounter: game.encounterConversationId !== null
		};
	}

	/** A text to an unknown number: takes TEXT_MINUTES, then their answer. */
	async send(userId: number, threadId: number, text: string): Promise<{ view?: UnknownThreadView; savedAs?: number; game: Game; problems: string[] }> {
		const { game, thread } = await this.find(userId, threadId);
		if (game.encounterConversationId !== null) {
			throw new GameActionError("You're talking to someone in person. Finish that first.", 409);
		}
		if (thread.state === 'blocked') throw new GameActionError('You blocked this number.', 409);
		const lines = splitLines(text);
		if (lines.length === 0) throw new GameActionError('Write something', 400);

		await this.insertTexts(thread.id, 'user', lines, game);
		const next = spendTimeAwake(game, TEXT_MINUTES);
		const [updated] = await db
			.update(games)
			.set({ day: next.day, hour: next.hour, minute: next.minute, hunger: next.hunger, fatigue: next.fatigue, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();

		// They took the money and ran: the number's dead now
		if (thread.state === 'gone') {
			await this.insertTexts(thread.id, 'system', ['Not delivered: this number is no longer in service'], updated);
			if (!thread.revealed) {
				await db.update(unknownThreads).set({ revealed: true }).where(eq(unknownThreads.id, thread.id));
				const scam = getScam(thread.scamId);
				await lifeService.log(updated, 'scam', `The number that took ${formatMoney(thread.paid)} from you is dead. It was ${scam?.label ?? 'a scam'}.`, 'bad');
			}
			return { view: await this.viewOf(updated, thread), game: updated, problems: [] };
		}
		// Gave up on you: they don't answer
		if (thread.state === 'quiet') {
			return { view: await this.viewOf(updated, thread), game: updated, problems: [] };
		}

		const problems: string[] = [];
		if (thread.kind === 'wrong_number') {
			const character = thread.characterId
				? (await db.select().from(characters).where(eq(characters.id, thread.characterId)).limit(1))[0]
				: undefined;
			if (!character) throw new GameActionError('They deleted their number', 404);
			await this.wrongNumberReply(updated, userId, thread, character);
			const mine = (await this.texts(thread.id)).filter((t) => t.role === 'user');
			const replies = new Set(mine.map((t) => `${t.sentDay}:${t.sentHour}:${t.sentMinute}`)).size;
			if (replies >= WRONG_NUMBER_SAVE_AFTER) {
				const savedAs = await this.save(updated, userId, thread, character);
				return { savedAs, game: updated, problems };
			}
		} else {
			const fresh = (await db.select().from(unknownThreads).where(eq(unknownThreads.id, thread.id)).limit(1))[0];
			problems.push(...(await this.scamReply(updated, userId, fresh, 'reply')));
		}
		const fresh = (await db.select().from(unknownThreads).where(eq(unknownThreads.id, thread.id)).limit(1))[0];
		return { view: await this.viewOf(updated, fresh), game: updated, problems };
	}

	/** The thread as `generateChatCompletion` reads a history. */
	private asHistory(texts: UnknownText[], name: string): Message[] {
		return texts.map(
			(t) =>
				({
					id: t.id,
					conversationId: 0,
					role: t.role,
					content: t.role === 'system' ? `[${t.content}]` : t.content,
					senderName: t.role === 'assistant' ? name : null
				}) as unknown as Message
		);
	}

	private async wrongNumberReply(game: Game, userId: number, thread: UnknownThread, character: Character): Promise<void> {
		const settings = await llmSettingsService.getUserSettings(userId);
		const userInfo = await personaService.getActiveUserInfo(userId);
		const note = (await readPrompt('text_wrong_number_reply'))
			.trim()
			.replaceAll('{{char}}', () => character.name)
			.replaceAll('{{user}}', () => userInfo.name)
			.replaceAll('{{intended}}', () => thread.intended ?? 'someone in their life');
		const scenario = [
			`${character.name} is texting a number they don't know, in the city of ${game.cityName}. It is now ${nowLine(game)}.`,
			`Where ${character.name} is and what they're doing right now is up to ${character.name}, and fits anything they've already said in this thread.`,
			'',
			note
		].join('\n');
		let reply;
		try {
			reply = await generateChatCompletion(this.asHistory(await this.texts(thread.id), character.name), character, settings, 'text', scenario, TEXT_PROMPT_KEY);
		} catch (error) {
			const reason = error instanceof Error ? error.message : 'unknown error';
			throw new GameActionError(`No answer: ${reason}`, 502);
		}
		const lines = splitLines(reply.content).filter((line) => !/^to:\s/i.test(line));
		await this.insertTexts(thread.id, 'assistant', lines, game);
	}

	/**
	 * Got talking: the wrong number goes in your phone as a contact, dated when
	 * they first texted, and the texts move into a normal thread with a notice.
	 * Returns their character id (the phone opens that thread).
	 */
	private async save(game: Game, userId: number, thread: UnknownThread, character: Character): Promise<number> {
		const texts = await this.texts(thread.id);
		await contactService.addMatch(game, character.id, WRONG_NUMBER_LOCATION_ID, { day: thread.day, hour: thread.hour, minute: thread.minute });
		const open = await textService.open(userId, character.id);
		if (!open) return character.id;
		const userInfo = await personaService.getActiveUserInfo(userId);
		const rows = texts.filter((t) => t.role !== 'system');
		if (rows.length > 0) {
			await db.insert(messages).values(
				rows.map((t) => ({
					conversationId: open.conversation.id,
					role: t.role,
					content: t.content,
					senderName: t.role === 'user' ? userInfo.name : character.name,
					sentDay: t.sentDay,
					sentHour: t.sentHour,
					sentMinute: t.sentMinute
				}))
			);
		}
		await textService.notice(userId, character.id, `[${userInfo.name} saved ${character.name}'s number]`);
		await db.delete(unknownThreads).where(eq(unknownThreads.id, thread.id));
		await lifeService.log(game, 'people', `${character.name} texted you by mistake, and now you've got their number.`, 'good');
		return character.id;
	}

	/**
	 * The scammer's next text. `why`: a reply to you, or straight after you
	 * paid (they come back for the next ask, or say goodbye and vanish).
	 * Returns problems to show (the LLM failed and a template went instead).
	 */
	private async scamReply(game: Game, userId: number, thread: UnknownThread, why: 'reply' | 'paid'): Promise<string[]> {
		const scam = getScam(thread.scamId);
		if (!scam) return [];
		const texts = await this.texts(thread.id);
		const yours = texts.filter((t) => t.role === 'user').length;
		const nextAsk = scam.asks[thread.asksPaid] ?? null;
		let instruction: string;
		let fallback: string;
		let newAsk: ScamAsk | null = null;
		if (why === 'paid' && !nextAsk) {
			instruction = `They just received ${formatMoney(thread.paid)} in total, the last of it a moment ago. Thank the player warmly and wrap up, sounding completely genuine. This is the last text they'll send.`;
			fallback = scam.farewell;
		} else if (why === 'paid' && nextAsk) {
			instruction = `The player just paid. Thank them, then (in the same reply) come back with the next ask: exactly ${formatMoney(nextAsk.amount)}, for ${nextAsk.pretext}. Make it sound like an unlucky snag, not greed.`;
			fallback = nextAsk.line;
			newAsk = nextAsk;
		} else if (thread.asking !== null) {
			instruction = `They're waiting on ${formatMoney(thread.asking)} for ${thread.askPretext}. Answer the player and keep pressing for exactly that amount: urgency, guilt, reassurance, whatever fits what the player just said.`;
			fallback = pick(scam.chatter);
		} else if (nextAsk && yours >= scam.askAfter) {
			instruction = `Make the ask now: exactly ${formatMoney(nextAsk.amount)}, for ${nextAsk.pretext}. Lead into it naturally from what the player just said.`;
			fallback = nextAsk.line;
			newAsk = nextAsk;
		} else {
			instruction = "Don't ask for money yet. Answer the player, build trust and keep them talking, steering toward the pitch.";
			fallback = pick(scam.chatter);
		}

		const problems: string[] = [];
		let lines: string[] = [];
		try {
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			const history = texts
				.map((t) => (t.role === 'system' ? `[${t.content}]` : `${t.role === 'user' ? userName : 'Them'}: ${t.content}`))
				.join('\n');
			const prompt = (await readPrompt('unknown_scam'))
				.replaceAll('{{user}}', () => userName)
				.replaceAll('{{number}}', () => thread.number)
				.replaceAll('{{city}}', () => game.cityName)
				.replaceAll('{{now}}', () => nowLine(game))
				.replaceAll('{{persona}}', () => scam.persona)
				.replaceAll('{{script}}', () => scam.script)
				.replaceAll('{{instruction}}', () => instruction)
				.replaceAll('{{history}}', () => history);
			const settings = await llmSettingsService.getUserSettings(userId);
			const result = await callLlm({ messages: [{ role: 'user', content: prompt }], settings, logType: 'unknown-scam', logCharacterName: thread.number });
			lines = splitLines(result.content).map((line) => line.replace(/^them:\s*/i, ''));
		} catch (error) {
			problems.push(`The scammer's reply was templated: ${error instanceof Error ? error.message : 'unknown error'}`);
		}
		if (lines.length === 0) lines = splitLines(fallback.replaceAll('{city}', game.cityName));
		await this.insertTexts(thread.id, 'assistant', lines, game);

		if (newAsk) {
			await db.update(unknownThreads).set({ asking: newAsk.amount, askPretext: newAsk.pretext }).where(eq(unknownThreads.id, thread.id));
			await this.insertTexts(thread.id, 'system', [`Asked for ${formatMoney(newAsk.amount)}`], game);
		}
		if (why === 'paid' && !nextAsk) {
			await db.update(unknownThreads).set({ state: 'gone' }).where(eq(unknownThreads.id, thread.id));
		}
		return problems;
	}

	/** Hand over what they asked for. Takes no time. */
	async pay(userId: number, threadId: number): Promise<{ view: UnknownThreadView; game: Game; problems: string[] }> {
		const { game, thread } = await this.find(userId, threadId);
		if (thread.state !== 'open' || thread.asking === null) throw new GameActionError("They haven't asked for anything", 409);
		const amount = thread.asking;
		if (game.money < amount) throw new GameActionError(`You don't have ${formatMoney(amount)}`, 409);
		const scam = getScam(thread.scamId);
		const [updated] = await db
			.update(games)
			.set({ money: Math.round((game.money - amount) * 100) / 100, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		const [paid] = await db
			.update(unknownThreads)
			.set({
				asking: null,
				askPretext: null,
				asksPaid: thread.asksPaid + 1,
				paid: Math.round((thread.paid + amount) * 100) / 100,
				followUps: 0,
				// A "fee" through their link: the card gets drained tomorrow
				...(scam?.skims && thread.skimDay === null ? { skimDay: game.day + 1 } : {})
			})
			.where(eq(unknownThreads.id, thread.id))
			.returning();
		await this.insertTexts(thread.id, 'system', [`You sent ${formatMoney(amount)}`], updated);
		await lifeService.log(updated, 'scam', `You sent ${formatMoney(amount)} to ${thread.number}.`, 'neutral');
		const problems = await this.scamReply(updated, userId, paid, 'paid');
		const fresh = (await db.select().from(unknownThreads).where(eq(unknownThreads.id, thread.id)).limit(1))[0];
		return { view: await this.viewOf(updated, fresh), game: updated, problems };
	}

	/** Block the number: no more texts either way. Takes no time. */
	async block(userId: number, threadId: number): Promise<{ view: UnknownThreadView }> {
		const { game, thread } = await this.find(userId, threadId);
		const [blocked] = await db
			.update(unknownThreads)
			.set({ state: 'blocked', asking: null, askPretext: null })
			.where(eq(unknownThreads.id, thread.id))
			.returning();
		await this.insertTexts(thread.id, 'system', ['You blocked this number'], game);
		return { view: await this.viewOf(game, blocked) };
	}


}

export const unknownNumberService = new UnknownNumberService();

/**
 * A "fee" paid through a scammer's link: the next day the card's drained
 * (skimAmount of your cash), once per thread.
 */
registerCatchUp('unknown-numbers', async (game) => {
	const due = await db
		.select()
		.from(unknownThreads)
		.where(and(eq(unknownThreads.gameId, game.id), inArray(unknownThreads.state, ['open', 'gone', 'blocked', 'quiet'])));
	let money = game.money;
	let changed = false;
	for (const thread of due) {
		if (thread.skimDay === null || game.day < thread.skimDay) continue;
		const amount = skimAmount(money);
		// Claimed once: the day goes, so it can't drain twice
		const claimed = await db
			.update(unknownThreads)
			.set({ skimDay: null, revealed: true })
			.where(and(eq(unknownThreads.id, thread.id), eq(unknownThreads.skimDay, thread.skimDay)))
			.returning({ id: unknownThreads.id });
		if (claimed.length === 0 || amount <= 0) continue;
		money = Math.round((money - amount) * 100) / 100;
		changed = true;
		const scam = getScam(thread.scamId);
		await lifeService.log(
			game,
			'scam',
			`Charges you don't recognise on your card: ${formatMoney(amount)} gone. That link from ${thread.number} was ${scam?.label ?? 'a scam'}.`,
			'bad'
		);
	}
	return changed ? { money } : undefined;
});
