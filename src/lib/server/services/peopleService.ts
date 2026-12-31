import { db } from '../db';
import {
	characters,
	contacts,
	conversations,
	coworkers,
	favours,
	games,
	hackFiles,
	lifeEvents,
	messages,
	peopleState,
	placeVisits,
	regulars,
	users
} from '../db/schema';
import type { Character, Favour, Game } from '../db/schema';
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, sql } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { memoryService } from './memoryService';
import { contactService } from './contactService';
import { rivalService } from './rivalService';
import { twistTalkLines } from './twistTalk';
import { pairKey, tieService } from './tieService';
import { fightTalkLines } from './fightTalk';
import { officeStaffIds } from './officeCast';
import { officeTalkLines } from './officeTalk';
import { lensTalkLines } from './lensTalk';
import { hackTalkLines } from './hackTalk';
import { webTalkLines } from './webTalk';
import { personaService } from './personaService';
import { getSocketServer } from '../socket';
import { getLocation, isOpenAt } from '$lib/game/city';
import { MINUTES_PER_HOUR, hourLabel, weekdayLabel } from '$lib/game/clock';
import { isAppMatch, isLensContact, metLabel } from '$lib/game/apps';
import { isWrongNumberContact } from '$lib/game/unknownNumbers';
import { isWebContact } from '$lib/game/web';
import type { TieLevel } from '$lib/game/drama';
import { getCareer, getJob } from '$lib/game/jobs';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { MEETUP_WAIT_HOURS, meetupOf } from '$lib/game/meetups';
import {
	COWORKER_CHANCE,
	EVENT_HOURS,
	FAVOUR_CHANCE_PER_HOUR,
	FAVOUR_KINDS,
	FAVOUR_LEAD_DAYS,
	LOAN_AMOUNTS,
	LOAN_ANSWER_HOURS,
	LOAN_REPAY_CHANCE,
	LOAN_REPAY_DAYS,
	MAX_COWORKERS,
	MOVE_EARLIEST_HOUR,
	MOVE_HOURS,
	MOVE_LATEST_HOUR,
	MOVE_WINDOW_HOURS,
	POINTS_FAVOUR_DECLINED,
	POINTS_FAVOUR_DONE,
	POINTS_FAVOUR_IGNORED,
	POINTS_FAVOUR_MISSED,
	POINTS_MEETUP_KEPT,
	POINTS_PER_ENCOUNTER_MESSAGE,
	POINTS_PER_TEXT,
	POINTS_STOOD_UP,
	REGULAR_AFTER_VISITS,
	REGULAR_CHANCE,
	absoluteMinutes,
	favourAsk,
	favourPlaces,
	inRegularHours,
	moveFits,
	pickRegularHours,
	regularHoursLabel,
	relationshipLine,
	taperedChatPoints,
	type FavourKind
} from '$lib/game/people';
import type { ActionResult } from './gameService';
import { STAFF_ENCOUNTER_CHANCE, staffLine, staffOnDuty } from './businessStaff';

type Moment = { day: number; hour: number; minute: number };

/** What `encounterService.roll` counts as a visit to a place. */
const VISIT_ACTIVITIES = ['arrived', 'waited', 'ate'];

/** An open favour, as their text thread and the city page's Do here show it. */
export interface FavourView {
	id: number;
	characterId: number;
	name: string;
	kind: FavourKind;
	state: 'asked' | 'accepted';
	ask: string;
	locationId: string | null;
	day: number | null;
	hour: number | null;
	amount: number | null;
}

/** Someone in the People app: everything you've found out about them. */
export interface PersonView {
	/** Null for a coworker you've yet to meet (Anonymous strangers), as are the name and image. */
	characterId: number | null;
	name: string | null;
	image: string | null;
	/** "Met at Corner Café", "Matched on Spark"; null for a coworker you've never talked to. */
	met: string | null;
	/** The last time you ran into each other. */
	lastSeen: { day: number; place: string } | null;
	/** Points, for people in your phone. */
	relationship: number | null;
	work: { place: string; former: boolean }[];
	regularAt: { place: string; hours: string }[];
	/** They're your rival (underworld), and the last they did about it. */
	rival: { kind: 'promotion' | 'standing'; place: string | null; how: string | null; latest: string | null } | null;
	/** Their friends and rivals among the other characters, and the last thing between them. */
	ties: { name: string; level: TieLevel; latest: string | null }[];
	/** Secrets of theirs you've read on their devices (Blackout). */
	secrets: string[];
}

/** The People app: everyone you know, and the place you're at. */
export interface PeopleView {
	everyone: PersonView[];
	here: {
		visits: number;
		youAreRegular: boolean;
		regular: { name: string | null; hours: string; inHours: boolean } | null;
	} | null;
}

function pick<T>(items: readonly T[]): T {
	return items[Math.floor(Math.random() * items.length)];
}

function round(points: number): number {
	return Math.round(points * 100) / 100;
}

/**
 * People from your routine: coworkers at your job, each public place's
 * regular, how close you are to the people in your phone, and the favours
 * they ask. Feeds `encounterService.roll` (who turns up) and the scenarios
 * (`scenarioLines`). Everything copes with an empty library: nobody is
 * assigned, nobody turns up.
 */
class PeopleService {
	// ── Coworkers ──

	/**
	 * You took a job: your coworkers there. The same job again brings back the
	 * ones you had; otherwise 1 to MAX_COWORKERS from the library, preferring
	 * people not already tied to you (another job's staff, a place's regular).
	 */
	async hire(game: Game, userId: number): Promise<void> {
		const job = getJob(game.jobId);
		if (!job) return;
		const former = await db
			.select()
			.from(coworkers)
			.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, job.id)));
		if (former.length > 0) {
			await db
				.update(coworkers)
				.set({ leftDay: null })
				.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, job.id)));
			return;
		}
		const chosen = await this.pickPeople(game.id, userId, 1 + Math.floor(Math.random() * MAX_COWORKERS));
		for (const characterId of chosen) {
			await db
				.insert(coworkers)
				.values({ gameId: game.id, characterId, jobId: job.id, locationId: job.locationId, sinceDay: game.day })
				.onConflictDoNothing();
		}
	}

	/** You quit: they're former coworkers now (the scenario says so), back if you return. */
	async quit(game: Game, jobId: string | null): Promise<void> {
		if (!jobId) return;
		await db
			.update(coworkers)
			.set({ leftDay: game.day })
			.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, jobId), isNull(coworkers.leftDay)));
	}

	/**
	 * Up to `count` library characters, people not yet tied to you in this life
	 * first (shuffled), then anyone.
	 */
	async pickPeople(gameId: number, userId: number, count: number): Promise<number[]> {
		const pool = (await db.select({ id: characters.id }).from(characters).where(eq(characters.userId, userId))).map((c) => c.id);
		if (pool.length === 0) return [];
		const tied = new Set([
			...(await db.select({ id: coworkers.characterId }).from(coworkers).where(eq(coworkers.gameId, gameId))).map((r) => r.id),
			...(await db.select({ id: regulars.characterId }).from(regulars).where(eq(regulars.gameId, gameId))).map((r) => r.id)
		]);
		const shuffled = [...pool].sort(() => Math.random() - 0.5);
		return [...shuffled.filter((id) => !tied.has(id)), ...shuffled.filter((id) => tied.has(id))].slice(0, count);
	}

	// ── Regulars and visits ──

	/** The place's regular in this life, picked the first time it's asked for (null with an empty library). */
	private async regularAt(gameId: number, userId: number, locationId: string) {
		const [existing] = await db
			.select()
			.from(regulars)
			.where(and(eq(regulars.gameId, gameId), eq(regulars.locationId, locationId)))
			.limit(1);
		if (existing) return existing;
		const place = getLocation(locationId);
		if (!place.isPublic) return null;
		const [characterId] = await this.pickPeople(gameId, userId, 1);
		if (characterId === undefined) return null;
		const [made] = await db
			.insert(regulars)
			.values({ gameId, locationId, characterId, ...pickRegularHours(place) })
			.onConflictDoNothing()
			.returning();
		return made ?? null;
	}

	private async visitsTo(gameId: number, locationId: string): Promise<number> {
		const [row] = await db
			.select({ visits: placeVisits.visits })
			.from(placeVisits)
			.where(and(eq(placeVisits.gameId, gameId), eq(placeVisits.locationId, locationId)))
			.limit(1);
		return row?.visits ?? 0;
	}

	/** Count a visit (arriving, waiting or eating at a public place); logs becoming a regular. */
	async visit(game: Pick<Game, 'id'>, locationId: string, activity: string, at: Moment): Promise<void> {
		if (!VISIT_ACTIVITIES.includes(activity.split(':')[0]) || !getLocation(locationId).isPublic) return;
		const [row] = await db
			.insert(placeVisits)
			.values({ gameId: game.id, locationId, visits: 1 })
			.onConflictDoUpdate({
				target: [placeVisits.gameId, placeVisits.locationId],
				set: { visits: sql`${placeVisits.visits} + 1` }
			})
			.returning();
		if (row?.visits === REGULAR_AFTER_VISITS) {
			await lifeService.log({ id: game.id, ...at }, 'people', `You're a regular at ${getLocation(locationId).name} now: faces there start to know yours.`, 'good', at);
		}
	}

	/**
	 * Someone tied to where you are who turns up, or null: after a shift, one of
	 * your coworkers (COWORKER_CHANCE); otherwise the place's regular, in their
	 * usual hours (REGULAR_CHANCE). The roll falls back to the library after.
	 */
	async tiedHere(userId: number, gameId: number, locationId: string, activity: string, at: Moment): Promise<number | null> {
		if (activity.startsWith('worked:')) {
			const staff = await db
				.select({ characterId: coworkers.characterId })
				.from(coworkers)
				.where(and(eq(coworkers.gameId, gameId), eq(coworkers.locationId, locationId), isNull(coworkers.leftDay)));
			if (staff.length > 0 && Math.random() < COWORKER_CHANCE) return pick(staff).characterId;
		}
		// At a business you own: one of your staff on shift (business)
		const onDuty = await staffOnDuty(gameId, locationId, at.hour);
		if (onDuty.length > 0 && Math.random() < STAFF_ENCOUNTER_CHANCE) return pick(onDuty);
		// Your rival (underworld) turns up more than chance would have it
		const rival = await rivalService.here(gameId);
		if (rival !== null) return rival;
		const regular = await this.regularAt(gameId, userId, locationId);
		if (regular && inRegularHours(regular, at.hour) && Math.random() < REGULAR_CHANCE) return regular.characterId;
		return null;
	}

	// ── Relationships ──

	private async state(gameId: number) {
		const [row] = await db.select().from(peopleState).where(eq(peopleState.gameId, gameId)).limit(1);
		if (row) return row;
		const [made] = await db.insert(peopleState).values({ gameId }).onConflictDoNothing().returning();
		return made ?? (await db.select().from(peopleState).where(eq(peopleState.gameId, gameId)).limit(1))[0];
	}

	/** Add points with someone in your phone (no contact, nothing to add to). */
	async addPoints(gameId: number, characterId: number, points: number): Promise<void> {
		if (points === 0) return;
		await db
			.update(contacts)
			.set({ relationship: sql`round(${contacts.relationship} + ${points}, 2)` })
			.where(and(eq(contacts.gameId, gameId), eq(contacts.characterId, characterId)));
	}

	/**
	 * Time together since the last count: every line you and they wrote in
	 * encounters (POINTS_PER_ENCOUNTER_MESSAGE) and texts (POINTS_PER_TEXT),
	 * toward the contact, tapered over each in-game day (taperedChatPoints).
	 * Texts carry their day; an encounter counts toward the day it began.
	 * Message ids only grow, so `creditedMessageId` is the
	 * "done up to"; it's moved first, compare-and-set, so two counts at once
	 * can't both pay.
	 */
	async credit(gameId: number): Promise<void> {
		const state = await this.state(gameId);
		const rows = await db
			.select({
				id: messages.id,
				characterId: conversations.characterId,
				isText: conversations.isTextThread,
				sentDay: messages.sentDay,
				encounterDay: conversations.encounterDay
			})
			.from(messages)
			.innerJoin(conversations, eq(conversations.id, messages.conversationId))
			.where(
				and(
					eq(conversations.gameId, gameId),
					gt(messages.id, state.creditedMessageId),
					inArray(messages.role, ['user', 'assistant'])
				)
			)
			.orderBy(messages.id);
		if (rows.length === 0) return;
		const upTo = Math.max(...rows.map((r) => r.id));
		const moved = await db
			.update(peopleState)
			.set({ creditedMessageId: upTo })
			.where(and(eq(peopleState.gameId, gameId), eq(peopleState.creditedMessageId, state.creditedMessageId)))
			.returning({ gameId: peopleState.gameId });
		if (moved.length === 0) return;
		const byCharacter = new Map<number, typeof rows>();
		for (const r of rows) byCharacter.set(r.characterId, [...(byCharacter.get(r.characterId) ?? []), r]);
		for (const [characterId, lines] of byCharacter) {
			const contact = await contactService.get(gameId, characterId);
			if (!contact) continue;
			let day = contact.chatDay;
			let today = contact.chatPointsToday;
			let gained = 0;
			for (const line of lines) {
				const lineDay = line.sentDay ?? line.encounterDay ?? day;
				if (lineDay > day) {
					day = lineDay;
					today = 0;
				}
				const before = taperedChatPoints(today);
				today += line.isText ? POINTS_PER_TEXT : POINTS_PER_ENCOUNTER_MESSAGE;
				gained += taperedChatPoints(today) - before;
			}
			await db.update(contacts).set({ chatDay: day, chatPointsToday: today }).where(eq(contacts.id, contact.id));
			await this.addPoints(gameId, characterId, round(gained));
		}
	}

	/** Their points with you, counted up to now (0 when they're not in your phone). */
	async relationshipOf(gameId: number, characterId: number): Promise<number> {
		await this.credit(gameId);
		return (await contactService.get(gameId, characterId))?.relationship ?? 0;
	}

	/** You turned up to a meetup (roll found them waiting); an event favour is done too. */
	async meetupKept(game: Game, characterId: number): Promise<void> {
		await this.addPoints(game.id, characterId, POINTS_MEETUP_KEPT);
		const [favour] = await db
			.select()
			.from(favours)
			.where(and(eq(favours.gameId, game.id), eq(favours.characterId, characterId), eq(favours.kind, 'event'), eq(favours.state, 'accepted')))
			.limit(1);
		if (favour) await this.settle(game, favour, 'done');
	}

	/** You didn't turn up (missedMeetups); an event favour is missed too. */
	async stoodUp(game: Game, characterId: number): Promise<void> {
		await this.addPoints(game.id, characterId, POINTS_STOOD_UP);
		const [favour] = await db
			.select()
			.from(favours)
			.where(and(eq(favours.gameId, game.id), eq(favours.characterId, characterId), eq(favours.kind, 'event'), eq(favours.state, 'accepted')))
			.limit(1);
		if (favour) await this.settle(game, favour, 'missed');
	}

	// ── Scenario ──

	/**
	 * Lines for the encounter or text scenario about how they fit in your life:
	 * coworkers (now or before), the regular at `locationId` (any place for
	 * texts: null), how close you are, and a favour they've asked.
	 * `conversationId` for an encounter, so its own conversation doesn't count
	 * as having met before.
	 */
	async scenarioLines(
		game: Game,
		character: Pick<Character, 'id' | 'name'>,
		userName: string,
		where: { locationId: string | null; conversationId?: number }
	): Promise<string[]> {
		const lines: string[] = [];
		const char = character.name;
		const met = await this.hasMet(game.id, character.id, where.conversationId);

		const staff = await db
			.select()
			.from(coworkers)
			.where(and(eq(coworkers.gameId, game.id), eq(coworkers.characterId, character.id)));
		for (const c of staff) {
			const place = getLocation(c.locationId).name;
			const job = getJob(c.jobId);
			if (c.leftDay === null) {
				lines.push(
					met
						? `${char} and ${userName} are coworkers at ${place}${job ? `, where ${userName} works as ${/^[aeiou]/i.test(job.title) ? 'an' : 'a'} ${job.title.toLowerCase()}` : ''}.`
						: `${char} works at ${place}, where ${userName} is on the staff too${job ? ` (as ${/^[aeiou]/i.test(job.title) ? 'an' : 'a'} ${job.title.toLowerCase()})` : ''}: they know each other by sight from work, even if they've never properly talked.`
				);
			} else {
				lines.push(`${char} used to work with ${userName} at ${place}, until ${userName} quit.`);
			}
		}

		// Working for you at a business you own (business)
		const boss = await staffLine(game.id, character.id, char, userName);
		if (boss) lines.push(boss);

		const regularRows = await db
			.select()
			.from(regulars)
			.where(
				and(
					eq(regulars.gameId, game.id),
					eq(regulars.characterId, character.id),
					where.locationId ? eq(regulars.locationId, where.locationId) : undefined
				)
			);
		for (const r of regularRows) {
			const place = getLocation(r.locationId).name;
			const youToo = (await this.visitsTo(game.id, r.locationId)) >= REGULAR_AFTER_VISITS;
			lines.push(
				youToo
					? `${char} is a regular at ${place}, and so is ${userName}: they've seen each other around there plenty${met ? '' : ', though they\'ve never spoken'}.`
					: `${char} is a regular at ${place}, usually there ${regularHoursLabel(r)}.`
			);
		}

		const contact = await contactService.get(game.id, character.id);
		if (contact) lines.push(relationshipLine(contact.relationship, char, userName));

		const open = await db
			.select()
			.from(favours)
			.where(and(eq(favours.gameId, game.id), eq(favours.characterId, character.id), inArray(favours.state, ['asked', 'accepted'])));
		for (const f of open) {
			lines.push(
				`${char} has asked ${userName} a favour by text: to ${favourAsk(f, (id) => getLocation(id).name)}. ` +
					(f.state === 'accepted' ? `${userName} said yes.` : `${userName} hasn't answered yet.`)
			);
		}
		// Friction with your rival (underworld)
		lines.push(...(await rivalService.lines(game, character, userName)));
		// What they've heard about you lately (plot twists): people in your phone only
		if (contact) lines.push(...(await twistTalkLines(game, char, userName)));
		// Their friends and rivals among the other characters
		lines.push(...(await tieService.lines(game, character)));
		// Your latest fight, and where you stand at the fight club: what shows, and what contacts have heard
		lines.push(...(await fightTalkLines(game, char, userName, contact !== null)));
		// What you've been up to at the office: coworkers saw it, contacts heard
		lines.push(...(await officeTalkLines(game, character, userName, { isContact: contact !== null, isCoworker: staff.some((c) => c.leftDay === null) })));
		// Your posts on Lens they've seen, and what they said under them
		lines.push(...(await lensTalkLines(game, character, userName, { isContact: contact !== null, met })));
		// What you've read on their devices, and whether they know somebody was in there
		lines.push(...(await hackTalkLines(game, character, userName)));
		// What they've put on the web lately, and what the two of you wrote to each other there
		lines.push(...(await webTalkLines(game, character, userName)));
		return lines;
	}

	private async hasMet(gameId: number, characterId: number, beforeConversationId?: number): Promise<boolean> {
		const [row] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					beforeConversationId !== undefined ? lt(conversations.id, beforeConversationId) : undefined
				)
			)
			.limit(1);
		return !!row;
	}

	// ── Favours ──

	/** Write a notice in their thread (made if needed), stamped `at`; the sidebar hears of it. */
	private async notice(game: Game, userId: number, characterId: number, content: string, at: Moment = game): Promise<void> {
		let [thread] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(and(eq(conversations.gameId, game.id), eq(conversations.characterId, characterId), eq(conversations.isTextThread, true)))
			.limit(1);
		if (!thread) {
			[thread] = await db
				.insert(conversations)
				.values({ userId, characterId, gameId: game.id, isActive: false, isTextThread: true })
				.returning({ id: conversations.id });
		}
		await db.insert(messages).values({
			conversationId: thread.id,
			role: 'system',
			content,
			sentDay: at.day,
			sentHour: at.hour,
			sentMinute: at.minute
		});
		const [character] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		getSocketServer()?.to(`user-${userId}`).emit('text-received', { characterId, name: character?.name });
	}

	/**
	 * They text you about a favour (`textService.textAbout` on the prompt
	 * `key`), in the background: nobody waits on it. If no text comes (an LLM
	 * failure, or you're with someone), `fallback` goes in the thread as a
	 * notice instead, so the thread still says what happened.
	 */
	private textAbout(game: Game, userId: number, characterId: number, key: string, values: Record<string, string>, fallback?: string): void {
		(async () => {
			// Imported here, not at the top: textService → peopleService → textService
			const { textService } = await import('./textService');
			let sent = false;
			try {
				sent = await textService.textAbout(game, userId, characterId, key, values);
			} catch (error) {
				console.error(`Failed to text about a favour (${key}):`, error);
			}
			if (!sent && fallback) await this.notice(game, userId, characterId, fallback);
		})().catch((error) => console.error(`Failed to text about a favour (${key}):`, error));
	}

	private async names(game: Game, userId: number, characterId: number) {
		const [character] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		return { char: character?.name ?? 'Someone', user: userName };
	}

	/** Open favours in this life (asked or accepted), oldest first; only theirs with `characterId`. */
	async openFavours(game: Game, characterId?: number): Promise<FavourView[]> {
		const rows = await db
			.select({ favour: favours, name: characters.name })
			.from(favours)
			.innerJoin(characters, eq(characters.id, favours.characterId))
			.where(
				and(
					eq(favours.gameId, game.id),
					inArray(favours.state, ['asked', 'accepted']),
					characterId !== undefined ? eq(favours.characterId, characterId) : undefined
				)
			);
		return rows.map(({ favour: f, name }) => ({
			id: f.id,
			characterId: f.characterId,
			name,
			kind: f.kind,
			state: f.state as 'asked' | 'accepted',
			ask: favourAsk(f, (id) => getLocation(id).name),
			locationId: f.locationId,
			day: f.day,
			hour: f.hour,
			amount: f.amount
		}));
	}

	/**
	 * Your answer to the favour they've asked, from their text thread: yes
	 * (accept) or no (decline, which after a yes is backing out). A 404 if
	 * nothing of theirs is open.
	 */
	async answer(game: Game, userId: number, characterId: number, yes: boolean): Promise<Game> {
		const [favour] = await db
			.select({ id: favours.id })
			.from(favours)
			.where(and(eq(favours.gameId, game.id), eq(favours.characterId, characterId), inArray(favours.state, ['asked', 'accepted'])))
			.limit(1);
		if (!favour) throw new GameActionError("They haven't asked you anything", 404);
		return yes ? this.accept(game, userId, favour.id) : this.decline(game, userId, favour.id);
	}

	/** A favour of yours in this life that's still open, or a 404/409. */
	private async openFavour(game: Game, favourId: number): Promise<Favour> {
		const [favour] = await db
			.select()
			.from(favours)
			.where(and(eq(favours.id, favourId), eq(favours.gameId, game.id)))
			.limit(1);
		if (!favour) throw new GameActionError('No such favour', 404);
		if (favour.state !== 'asked' && favour.state !== 'accepted') {
			throw new GameActionError('That favour is no longer open', 409);
		}
		return favour;
	}

	/**
	 * Say yes. A loan is handed over now (you need the money); their thing
	 * becomes a meetup with them (replacing any other plan); moving needs you
	 * there at the time (Do it). Takes no time.
	 */
	async accept(game: Game, userId: number, favourId: number): Promise<Game> {
		const favour = await this.openFavour(game, favourId);
		if (favour.state === 'accepted') throw new GameActionError('You already said yes', 409);
		const { char, user } = await this.names(game, userId, favour.characterId);
		let updated = game;
		if (favour.kind === 'loan') {
			const amount = favour.amount ?? 0;
			if (game.money < amount) throw new GameActionError(`You don't have ${formatMoney(amount)} to lend`, 409);
			[updated] = await db
				.update(games)
				.set({ money: round(game.money - amount), updatedAt: new Date() })
				.where(eq(games.id, game.id))
				.returning();
			await db.update(favours).set({ state: 'done', repayDay: game.day + LOAN_REPAY_DAYS }).where(eq(favours.id, favour.id));
			await this.addPoints(game.id, favour.characterId, POINTS_FAVOUR_DONE);
			await this.notice(game, userId, favour.characterId, `[${user} lent ${char} ${formatMoney(amount)}]`);
			await lifeService.log(game, 'people', `You lent ${char} ${formatMoney(amount)}. They say they'll pay you back ${weekdayLabel(game.day + LOAN_REPAY_DAYS)}.`, 'neutral');
			return updated;
		}
		if (favour.kind === 'event') {
			await contactService.planMeetup(game, favour.characterId, favour.locationId!, favour.day!, favour.hour!);
		}
		await db.update(favours).set({ state: 'accepted' }).where(eq(favours.id, favour.id));
		await this.notice(game, userId, favour.characterId, `[${user} said yes to ${char}'s favour: ${favourAsk(favour, (id) => getLocation(id).name)}]`);
		return updated;
	}

	/** Say no. A small drop. Takes no time. */
	async decline(game: Game, userId: number, favourId: number): Promise<Game> {
		const favour = await this.openFavour(game, favourId);
		if (favour.state === 'accepted' && favour.kind === 'event') {
			const contact = await contactService.get(game.id, favour.characterId);
			const meetup = contact && meetupOf(contact);
			if (meetup && meetup.locationId === favour.locationId && meetup.day === favour.day && meetup.hour === favour.hour) {
				await contactService.cancelMeetup(game, favour.characterId);
			}
		}
		const { char, user } = await this.names(game, userId, favour.characterId);
		await db.update(favours).set({ state: 'declined' }).where(eq(favours.id, favour.id));
		// Backing out after saying yes is worse than a straight no
		await this.addPoints(game.id, favour.characterId, favour.state === 'accepted' ? POINTS_FAVOUR_MISSED : POINTS_FAVOUR_DECLINED);
		await this.notice(game, userId, favour.characterId, `[${user} ${favour.state === 'accepted' ? 'backed out of' : 'said no to'} ${char}'s favour]`);
		return game;
	}

	/**
	 * Help them move: at the place, from the hour they asked for until
	 * MOVE_WINDOW_HOURS after. Takes MOVE_HOURS (spendTime: you can pass out
	 * after, and it still counts). Whoever was here has moved on; you were busy,
	 * so nothing rolls.
	 */
	async doFavour(game: Game, userId: number, favourId: number): Promise<ActionResult> {
		const favour = await this.openFavour(game, favourId);
		if (favour.kind !== 'move') throw new GameActionError("That isn't something you do on the spot", 400);
		const place = getLocation(favour.locationId!);
		if (game.locationId !== place.id) throw new GameActionError(`You need to be at ${place.name}`, 400);
		const start = absoluteMinutes({ day: favour.day!, hour: favour.hour!, minute: 0 });
		const now = absoluteMinutes(game);
		if (now < start) throw new GameActionError(`They're expecting you ${weekdayLabel(favour.day!)} at ${hourLabel(favour.hour!)}`, 409);
		if (now >= start + MOVE_WINDOW_HOURS * MINUTES_PER_HOUR) throw new GameActionError("You're too late: they've done it without you", 409);

		const spent = spendTime(game, MOVE_HOURS * MINUTES_PER_HOUR);
		const charisma = await lifeService.gainSkill(game, 'charisma', MOVE_HOURS * 5);
		const [updated] = await db
			.update(games)
			.set({ ...spent.set, encounterCharacterId: null, encounterApproach: null, encounterActivity: null, encounterConversationId: null, skills: charisma.skills, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		await this.settle(updated, favour, 'done', userId);
		memoryService.summariseEnded(game.id, userId);
		// Imported here, not at the top: textService → peopleService → textService
		const { textService } = await import('./textService');
		textService.missedMeetups(game.id, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Close a favour: points, a notice in their thread, a feed line. */
	private async settle(game: Game, favour: Favour, outcome: 'done' | 'ignored' | 'missed', userId?: number, at: Moment = game): Promise<void> {
		const closed = await db
			.update(favours)
			.set({ state: outcome })
			.where(and(eq(favours.id, favour.id), inArray(favours.state, ['asked', 'accepted'])))
			.returning({ id: favours.id });
		if (closed.length === 0) return;
		const points = outcome === 'done' ? POINTS_FAVOUR_DONE : outcome === 'missed' ? POINTS_FAVOUR_MISSED : POINTS_FAVOUR_IGNORED;
		await this.addPoints(game.id, favour.characterId, points);
		const owner = userId ?? (await db.select({ userId: games.userId }).from(games).where(eq(games.id, game.id)).limit(1))[0]?.userId;
		if (owner === undefined) return;
		const { char, user } = await this.names(game, owner, favour.characterId);
		const what = favour.kind === 'move' ? 'help moving' : favour.kind === 'event' ? 'coming to their thing' : 'the loan';
		const text =
			outcome === 'done'
				? favour.kind === 'move'
					? `You helped ${char} move. They won't forget it.`
					: `You turned up for ${char}. It meant a lot to them.`
				: outcome === 'missed'
					? `You said yes to ${char} (${what}) and didn't turn up.`
					: `You never answered ${char} about ${what}.`;
		await lifeService.log(game, 'people', text, outcome === 'done' ? 'good' : 'bad', at);
		await this.notice(
			game,
			owner,
			favour.characterId,
			outcome === 'done'
				? `[${user} ${favour.kind === 'move' ? 'helped' : 'came through for'} ${char}]`
				: outcome === 'missed'
					? `[${user} didn't turn up for ${char}'s favour]`
					: `[${user} never answered ${char}'s favour]`,
			at
		);

		// They text about it. Not for their thing: you were there with them,
		// or they've already texted about being stood up (textService).
		if (favour.kind === 'event' && outcome !== 'ignored') return;
		const ask = favourAsk(favour, (id) => getLocation(id).name);
		const place = getLocation(favour.locationId ?? '').name;
		const whatHappened =
			outcome === 'done'
				? `${user} helped ${char} move house: ${MOVE_HOURS} hours of carrying boxes at ${place}.`
				: outcome === 'missed'
					? `${user} said yes to helping ${char} move house at ${place}, ${weekdayLabel(favour.day!)} (day ${favour.day}) at ${hourLabel(favour.hour!)}, and never turned up. ${char} waited, then did it without them.`
					: `${char} texted ${user} asking them to ${ask}, and ${user} never answered. Now it's too late.`;
		this.textAbout(game, owner, favour.characterId, 'text_favour_after', { what_happened: whatHappened });
	}

	/**
	 * Ask a favour of you, from someone in your phone who's not here with you,
	 * unless one is still open (whoever's it is): a kind that fits (their thing needs no meetup planned
	 * with them already), at a place and time it can happen.
	 */
	private async ask(game: Game, userId: number, at: Moment): Promise<void> {
		if ((await this.openFavours(game)).length > 0) return;
		const people = await db.select().from(contacts).where(eq(contacts.gameId, game.id));
		const free = people.filter((c) => c.characterId !== game.encounterCharacterId);
		if (free.length === 0) return;
		const contact = pick(free);
		const kinds = FAVOUR_KINDS.filter((k) => k !== 'event' || !meetupOf(contact));
		const kind = pick(kinds);
		const now = absoluteMinutes(at);
		let values: { locationId: string | null; day: number | null; hour: number | null; amount: number | null; answerBy: number };
		if (kind === 'loan') {
			values = { locationId: null, day: null, hour: null, amount: pick(LOAN_AMOUNTS), answerBy: now + LOAN_ANSWER_HOURS * MINUTES_PER_HOUR };
		} else {
			const day = at.day + 1 + Math.floor(Math.random() * FAVOUR_LEAD_DAYS);
			const slots = favourPlaces(kind).flatMap((place) =>
				(kind === 'event' ? [...EVENT_HOURS] : Array.from({ length: 24 }, (_, h) => h))
					.filter((hour) => (kind === 'event' ? isOpenAt(place, hour) : moveFits(place, hour) && hour >= MOVE_EARLIEST_HOUR && hour <= MOVE_LATEST_HOUR))
					.map((hour) => ({ locationId: place.id, hour }))
			);
			if (slots.length === 0) return;
			const slot = pick(slots);
			values = { ...slot, day, amount: null, answerBy: absoluteMinutes({ day, hour: slot.hour, minute: 0 }) };
		}
		const [favour] = await db
			.insert(favours)
			.values({ gameId: game.id, characterId: contact.characterId, kind, ...values, askedDay: at.day, askedHour: at.hour, askedMinute: at.minute })
			.returning();
		const { char, user } = await this.names(game, userId, contact.characterId);
		const ask = favourAsk(favour, (id) => getLocation(id).name);
		// They text you to ask; the notice only if that text doesn't come
		this.textAbout(game, userId, contact.characterId, 'text_favour_ask', { ask }, `[${char} asked ${user} a favour: ${ask}]`);
		await lifeService.log(game, 'people', `${char} texted asking a favour: ${ask}.`, 'neutral', at);
	}

	/**
	 * The people catch-up: count time together toward relationships, close
	 * favours whose time has gone (unanswered = ignored; said yes and didn't
	 * come = missed), pay back loans that are due, and maybe ask a new favour
	 * (FAVOUR_CHANCE_PER_HOUR for each hour since the last check). Never while
	 * you're with someone (no texts then); the next catch-up does it.
	 */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		await this.credit(game.id);
		const now = absoluteMinutes(game);

		const open = await db
			.select()
			.from(favours)
			.where(and(eq(favours.gameId, game.id), inArray(favours.state, ['asked', 'accepted'])));
		for (const f of open) {
			const closesAt =
				f.state === 'asked'
					? f.answerBy
					: f.kind === 'move'
						? absoluteMinutes({ day: f.day!, hour: f.hour!, minute: 0 }) + MOVE_WINDOW_HOURS * MINUTES_PER_HOUR
						: absoluteMinutes({ day: f.day!, hour: f.hour!, minute: 0 }) + MEETUP_WAIT_HOURS * MINUTES_PER_HOUR;
			if (now >= closesAt) await this.settle(game, f, f.state === 'asked' ? 'ignored' : 'missed', userId);
		}

		let money = game.money;
		const due = await db
			.select({ favour: favours, name: characters.name })
			.from(favours)
			.innerJoin(characters, eq(characters.id, favours.characterId))
			.where(and(eq(favours.gameId, game.id), eq(favours.kind, 'loan'), eq(favours.state, 'done'), sql`${favours.repayDay} <= ${game.day}`));
		for (const { favour, name } of due) {
			await db.update(favours).set({ repayDay: null }).where(eq(favours.id, favour.id));
			const at = { day: favour.repayDay!, hour: 12, minute: 0 };
			if (Math.random() < LOAN_REPAY_CHANCE) {
				money = round(money + (favour.amount ?? 0));
				await lifeService.log(game, 'people', `${name} paid back the ${formatMoney(favour.amount ?? 0)} you lent them.`, 'good', at);
				const user = (await personaService.getActiveUserInfo(userId)).name;
				this.textAbout(game, userId, favour.characterId, 'text_favour_after', {
					what_happened: `${name} borrowed ${formatMoney(favour.amount ?? 0)} from ${user} ${LOAN_REPAY_DAYS} days ago, and has just paid it all back.`
				});
			} else {
				await this.addPoints(game.id, favour.characterId, -POINTS_FAVOUR_DONE);
				await lifeService.log(game, 'people', `${name} never paid back the ${formatMoney(favour.amount ?? 0)}. Lesson learned.`, 'bad', at);
			}
		}

		const state = await this.state(game.id);
		if (game.encounterConversationId === null) {
			if (state.favoursCheckedAt === 0) {
				// First check in this life: start counting from now
				await db.update(peopleState).set({ favoursCheckedAt: now }).where(eq(peopleState.gameId, game.id));
			} else if (now > state.favoursCheckedAt) {
				const hours = (now - state.favoursCheckedAt) / MINUTES_PER_HOUR;
				const moved = await db
					.update(peopleState)
					.set({ favoursCheckedAt: now })
					.where(and(eq(peopleState.gameId, game.id), eq(peopleState.favoursCheckedAt, state.favoursCheckedAt)))
					.returning({ gameId: peopleState.gameId });
				if (moved.length > 0 && Math.random() < 1 - Math.pow(1 - FAVOUR_CHANCE_PER_HOUR, hours)) {
					await this.ask(game, userId, game);
				}
			}
		}
		if (money !== game.money) return { money };
	}

	// ── City page ──

	/**
	 * Everyone you've met in this life (or have in your phone, or work with),
	 * closest first, then whoever you saw last, with what you've found out.
	 */
	private async everyone(game: Game, userId: number): Promise<PersonView[]> {
		const [user] = await db.select({ anonymous: users.anonymousStrangers }).from(users).where(eq(users.id, userId)).limit(1);
		const talks = await db
			.select({
				characterId: conversations.characterId,
				isText: conversations.isTextThread,
				locationId: conversations.encounterLocationId,
				day: conversations.encounterDay
			})
			.from(conversations)
			.where(eq(conversations.gameId, game.id))
			.orderBy(asc(conversations.id));
		const phone = new Map((await db.select().from(contacts).where(eq(contacts.gameId, game.id))).map((c) => [c.characterId, c]));
		const staff = await db.select().from(coworkers).where(eq(coworkers.gameId, game.id)).orderBy(asc(coworkers.id));
		const regularRows = await db.select().from(regulars).where(eq(regulars.gameId, game.id));
		const rival = await rivalService.get(game.id);
		const [lastJab] = rival
			? await db
					.select({ text: lifeEvents.text })
					.from(lifeEvents)
					.where(and(eq(lifeEvents.gameId, game.id), eq(lifeEvents.kind, 'rival')))
					.orderBy(desc(lifeEvents.id))
					.limit(1)
			: [];
		const secrets = await db
			.select({ characterId: hackFiles.characterId, secret: hackFiles.secret })
			.from(hackFiles)
			.where(
				and(
					eq(hackFiles.gameId, game.id),
					eq(hackFiles.kind, 'secret'),
					eq(hackFiles.pending, false),
					lte(hackFiles.readyAt, absoluteMinutes(game))
				)
			)
			.orderBy(asc(hackFiles.id));
		const ties = await tieService.all(game.id);
		const latest = await tieService.latest(game.id);

		// The people at the office are introduced on your first day
		const introduced = new Set(Object.values(await officeStaffIds(game.id)));
		const met = new Set([...talks.map((t) => t.characterId), ...phone.keys()]);
		const ids = new Set([...met, ...staff.filter((s) => s.leftDay === null).map((s) => s.characterId)]);
		if (ids.size === 0) return [];
		const rows = await db
			.select({ id: characters.id, name: characters.name, thumbnail: characters.thumbnailData, image: characters.imageData })
			.from(characters)
			.where(inArray(characters.id, [...ids]));

		return rows
			.map((c): PersonView => {
				const stranger = !!user?.anonymous && !met.has(c.id) && !introduced.has(c.id);
				const contact = phone.get(c.id);
				const encounters = talks.filter((t) => t.characterId === c.id && !t.isText && t.locationId !== null);
				const last = encounters.findLast((e) => e.day !== null);
				const rivalCareer = rival ? getCareer(rival.jobId) : null;
				// Met through an app or a wrong number, that's how; else the first time you ran into them
				const viaPhone = contact && (isAppMatch(contact.locationId) || isLensContact(contact.locationId) || isWrongNumberContact(contact.locationId) || isWebContact(contact.locationId));
				const metAt = viaPhone ? contact.locationId : (encounters[0]?.locationId ?? contact?.locationId);
				return {
					characterId: stranger ? null : c.id,
					name: stranger ? null : c.name,
					image: stranger ? null : c.thumbnail || c.image,
					met: metAt ? metLabel(metAt) : null,
					lastSeen: last ? { day: last.day!, place: getLocation(last.locationId!).name } : null,
					relationship: contact?.relationship ?? null,
					work: staff
						.filter((s) => s.characterId === c.id)
						.map((s) => ({ place: getLocation(s.locationId).name, former: s.leftDay !== null })),
					regularAt: stranger
						? []
						: regularRows
								.filter((r) => r.characterId === c.id)
								.map((r) => ({ place: getLocation(r.locationId).name, hours: regularHoursLabel(r) })),
					rival:
						rival?.characterId === c.id
							? {
									kind: rival.kind,
									place: rivalCareer ? getLocation(rivalCareer.locationId).name : null,
									how: rival.resolvedDay !== null ? (rival.resolvedHow ?? 'came out on top') : null,
									latest: lastJab?.text ?? null
								}
							: null,
					ties: stranger
						? []
						: (ties.get(c.id) ?? []).map((t) => ({ name: t.name, level: t.level, latest: latest.get(pairKey(c.id, t.characterId)) ?? null })),
					secrets: secrets.filter((f) => f.characterId === c.id && f.secret).map((f) => f.secret)
				};
			})
			.sort(
				(a, b) =>
					Number(b.relationship !== null) - Number(a.relationship !== null) || (b.relationship ?? 0) - (a.relationship ?? 0) || (b.lastSeen?.day ?? 0) - (a.lastSeen?.day ?? 0) || (a.name ?? '~').localeCompare(b.name ?? '~')
			);
	}

	/** Everyone you know, and this place's regular (names hidden for strangers). */
	async cityView(game: Game, userId: number, isStranger: (characterId: number) => Promise<boolean>): Promise<PeopleView> {
		const view: PeopleView = { everyone: await this.everyone(game, userId), here: null };
		const place = getLocation(game.locationId);
		if (place.isPublic) {
			const regular = await this.regularAt(game.id, userId, place.id);
			const [who] = regular
				? await db.select({ name: characters.name }).from(characters).where(eq(characters.id, regular.characterId)).limit(1)
				: [];
			const visits = await this.visitsTo(game.id, place.id);
			view.here = {
				visits,
				youAreRegular: visits >= REGULAR_AFTER_VISITS,
				regular:
					regular && who
						? {
								name: (await isStranger(regular.characterId)) ? null : who.name,
								hours: regularHoursLabel(regular),
								inHours: inRegularHours(regular, game.hour)
							}
						: null
			};
		}
		return view;
	}
}

export const peopleService = new PeopleService();

registerCatchUp('people', (game, userId) => peopleService.catchUp(game, userId));

