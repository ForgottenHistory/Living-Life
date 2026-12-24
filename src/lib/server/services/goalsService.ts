import { db } from '../db';
import { contacts, games, houseParties, lifeChapters, lifeEvents, lifeMilestones, placeVisits, properties } from '../db/schema';
import { and, asc, desc, eq, gt, gte, like } from 'drizzle-orm';
import type { Game, LifeChapter } from '../db/schema';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { memoryService } from './memoryService';
import { personaService } from './personaService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { readPrompt } from '../prompts';
import { processConditionals } from '../llm';
import { timeLabel, weekdayLabel } from '$lib/game/clock';
import { getHome } from '$lib/game/homes';
import { getCareer } from '$lib/game/jobs';
import { propertiesValue } from '$lib/game/properties';
import { skillLevel, skillLevels } from '$lib/game/skills';
import { REGULAR_AFTER_VISITS, RELATIONSHIP_LEVELS } from '$lib/game/people';
import { seasonLabel } from '$lib/game/seasons';
import {
	CHAPTER_EVERY_WEEKS,
	getAspiration,
	milestoneByKey,
	milestoneKey,
	type GoalContext
} from '$lib/game/goals';

/** Week of the life, 1-based (as cityLifeService's weekOf). */
const weekOf = (day: number) => Math.floor((day - 1) / 7) + 1;

/** Facts kept in life_milestones beside the milestones: someone stayed the night. */
const STAYED_PREFIX = 'stayed:';

/** A milestone as the panel and the story page show it. */
export interface MilestoneView {
	key: string;
	label: string;
	description: string;
	done: boolean;
	/** When it was reached, for done ones. */
	at: { day: number; hour: number; minute: number } | null;
	progress?: { current: number; target: number };
}

export interface GoalsView {
	aspiration: { id: string; label: string; pitch: string } | null;
	milestones: MilestoneView[];
	/** All reached. */
	complete: boolean;
	chapters: number;
}

/**
 * Life goals: the aspiration you chose, its milestones (checked by the
 * `goals` catch-up), and the chapters of your story the Content LLM writes
 * at milestones and every CHAPTER_EVERY_WEEKS weeks.
 */
class GoalsService {
	/** Everything the milestone checks look at, as of now. */
	async context(game: Game): Promise<GoalContext> {
		const people = await db
			.select({ characterId: contacts.characterId, relationship: contacts.relationship })
			.from(contacts)
			.where(eq(contacts.gameId, game.id));
		const stayed = new Set((await this.facts(game.id, STAYED_PREFIX)).map((k) => Number(k.slice(STAYED_PREFIX.length))));
		const atLeast = (id: string) => people.filter((p) => p.relationship >= levelMin(id));
		const friends = atLeast('friend').length;
		const closeFriends = atLeast('close').length;
		const best = atLeast('best');

		const parties = await db
			.select({ guests: houseParties.guests })
			.from(houseParties)
			.where(eq(houseParties.gameId, game.id));
		const regulars = await db
			.select({ id: placeVisits.locationId })
			.from(placeVisits)
			.where(and(eq(placeVisits.gameId, game.id), gte(placeVisits.visits, REGULAR_AFTER_VISITS)));

		const { marketService } = await import('./marketService');
		const shares = (await marketService.portfolio(game)).value;
		const property = propertiesValue(await db.select().from(properties).where(eq(properties.gameId, game.id)));
		const career = getCareer(game.jobId);
		const levels = Object.values(skillLevels(game.skills));
		return {
			money: game.money,
			netWorth: game.money + shares + property - game.rentOwed,
			homeTier: getHome(game.homeId)?.tier ?? 0,
			hasJob: career !== null,
			jobRank: career ? game.jobRank : 0,
			topRank: career !== null && game.jobRank >= career.ranks.length - 1,
			bestSkill: levels.length > 0 ? Math.max(...levels) : 0,
			creativity: skillLevel(game.skills, 'creativity'),
			contacts: people.length,
			friends,
			closeFriends,
			bestFriends: best.length,
			someoneStayed: stayed.size > 0,
			partner: best.some((p) => stayed.has(p.characterId)),
			regularAt: regulars.length,
			partiesHosted: parties.length,
			biggestParty: Math.max(0, ...parties.map((p) => parseIds(p.guests).length)),
			casinoNet: game.casinoNet,
			daysFree: career === null && game.freeSinceDay !== null ? game.day - game.freeSinceDay : 0
		};
	}

	private async facts(gameId: number, prefix: string): Promise<string[]> {
		const rows = await db
			.select({ key: lifeMilestones.key })
			.from(lifeMilestones)
			.where(and(eq(lifeMilestones.gameId, gameId), like(lifeMilestones.key, `${prefix}%`)));
		return rows.map((r) => r.key);
	}

	/** Record a key once (milestone or fact); true if it's new. */
	private async record(game: Game, key: string): Promise<boolean> {
		const made = await db
			.insert(lifeMilestones)
			.values({ gameId: game.id, key, day: game.day, hour: game.hour, minute: game.minute })
			.onConflictDoNothing()
			.returning();
		return made.length > 0;
	}

	/** The aspiration's milestones, done or not, with progress. */
	async view(game: Game): Promise<GoalsView> {
		const aspiration = getAspiration(game.aspiration);
		const chapters = (await db.select({ id: lifeChapters.id }).from(lifeChapters).where(eq(lifeChapters.gameId, game.id))).length;
		if (!aspiration) return { aspiration: null, milestones: [], complete: false, chapters };
		const reached = await this.reached(game.id);
		const ctx = await this.context(game);
		const milestones = aspiration.milestones.map((m) => {
			const key = milestoneKey(aspiration, m);
			const at = reached.get(key) ?? null;
			const check = m.check(ctx);
			return { key, label: m.label, description: m.description, done: at !== null, at, progress: at ? undefined : check.progress };
		});
		return {
			aspiration: { id: aspiration.id, label: aspiration.label, pitch: aspiration.pitch },
			milestones,
			complete: milestones.every((m) => m.done),
			chapters
		};
	}

	/** Reached milestone keys and when. */
	private async reached(gameId: number): Promise<Map<string, { day: number; hour: number; minute: number }>> {
		const rows = await db.select().from(lifeMilestones).where(eq(lifeMilestones.gameId, gameId));
		return new Map(rows.filter((r) => !r.key.startsWith(STAYED_PREFIX)).map((r) => [r.key, { day: r.day, hour: r.hour, minute: r.minute }]));
	}

	/** Every milestone reached in this life, oldest first, for the story page. */
	async achieved(gameId: number): Promise<{ key: string; aspiration: string; label: string; description: string; day: number; hour: number; minute: number }[]> {
		const rows = await db
			.select()
			.from(lifeMilestones)
			.where(eq(lifeMilestones.gameId, gameId))
			.orderBy(asc(lifeMilestones.id));
		return rows.flatMap((r) => {
			const found = milestoneByKey(r.key);
			return found
				? [{ key: r.key, aspiration: found.aspiration.label, label: found.milestone.label, description: found.milestone.description, day: r.day, hour: r.hour, minute: r.minute }]
				: [];
		});
	}

	/** Choose (or change) what you're living for. Takes no time; checks at once. */
	async setAspiration(gameId: number, userId: number, aspirationId: string): Promise<{ game: Game } | null> {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game) return null;
		const aspiration = getAspiration(aspirationId);
		if (!aspiration) throw new GameActionError('No such aspiration', 400);
		if (game.aspiration === aspiration.id) throw new GameActionError(`You're already living as a ${aspiration.label}`, 409);
		const [updated] = await db
			.update(games)
			.set({ aspiration: aspiration.id, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'goal', `You set your sights on a new life goal: ${aspiration.label}. ${aspiration.pitch}`, 'neutral');
		return { game: await lifeService.catchUp(updated, userId) };
	}

	/**
	 * The `goals` catch-up: keep the facts the checks need (someone stayed the
	 * night, how long you've been without a job), then record any milestone of
	 * your aspiration that's now reached, with a feed line. A milestone (or a
	 * chapter falling due) starts a chapter in the background.
	 */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		const set: Partial<Game> = {};
		if (game.encounterApproach === 'stayed' && game.encounterCharacterId !== null) {
			await this.record(game, `${STAYED_PREFIX}${game.encounterCharacterId}`);
		}
		const employed = getCareer(game.jobId) !== null;
		if (employed && game.freeSinceDay !== null) set.freeSinceDay = null;
		if (!employed && game.freeSinceDay === null) set.freeSinceDay = game.day;
		const current = { ...game, ...set };

		const reachedNow: string[] = [];
		const aspiration = getAspiration(current.aspiration);
		if (aspiration) {
			const reached = await this.reached(game.id);
			const pending = aspiration.milestones.filter((m) => !reached.has(milestoneKey(aspiration, m)));
			if (pending.length > 0) {
				const ctx = await this.context(current);
				for (const m of pending) {
					if (!m.check(ctx).done) continue;
					if (!(await this.record(current, milestoneKey(aspiration, m)))) continue;
					reachedNow.push(m.label);
					await lifeService.log(current, 'goal', `Milestone reached: ${m.label}. ${m.description}.`, 'good');
				}
				if (reachedNow.length > 0 && reachedNow.length === pending.length) {
					await lifeService.log(current, 'goal', `Every ${aspiration.label} milestone reached. Whatever comes next, this chapter of your life is complete.`, 'good');
				}
			}
		}

		const week = weekOf(game.day);
		const due = week >= current.chapterWeek + CHAPTER_EVERY_WEEKS;
		if (due) set.chapterWeek = week;
		if (reachedNow.length > 0 || due) {
			this.writeChapter(current, userId, reachedNow, reachedNow.length > 0 ? `milestone: ${reachedNow.join(', ')}` : `week ${week}`);
		}
		return Object.keys(set).length > 0 ? set : undefined;
	}

	async chapters(gameId: number): Promise<LifeChapter[]> {
		return db.select().from(lifeChapters).where(eq(lifeChapters.gameId, gameId)).orderBy(asc(lifeChapters.id));
	}

	private inFlight = new Set<number>();

	/**
	 * Write the next chapter of your story from the feed since the last one,
	 * the people you met, and any milestones just reached, on the Content LLM
	 * (`content_life_chapter.txt`). In the background: a failure is logged and
	 * not retried (as the weekly recap). Skipped when nothing has happened since
	 * the last chapter. One at a time per life.
	 */
	async writeChapter(game: Game, userId: number, milestones: string[], reason: string): Promise<void> {
		if (this.inFlight.has(game.id)) return;
		this.inFlight.add(game.id);
		try {
			const [previous] = await db
				.select()
				.from(lifeChapters)
				.where(eq(lifeChapters.gameId, game.id))
				.orderBy(desc(lifeChapters.id))
				.limit(1);
			// Feed lines since the last chapter (all of them for the first), leaving out the headlines
			const since = previous ? previous.createdAt : new Date(0);
			const events = (
				await db
					.select()
					.from(lifeEvents)
					.where(and(eq(lifeEvents.gameId, game.id), gt(lifeEvents.createdAt, since)))
					.orderBy(asc(lifeEvents.id))
			).filter((e) => e.kind !== 'news');
			if (events.length === 0) return;
			const firstDay = events[0].day;
			const memories = (await memoryService.getMemories(game.id))
				.filter((m) => m.day !== null && m.day >= firstDay)
				.reverse();

			const userName = (await personaService.getActiveUserInfo(userId)).name;
			const aspiration = getAspiration(game.aspiration);
			const feed = events.map((e) => `- Day ${e.day}, ${weekdayLabel(e.day)} ${timeLabel(e.hour, e.minute)}: ${e.text}`).join('\n');
			const met = memories.map((m) => `- ${m.characterName} (day ${m.day}): ${m.summary}`).join('\n');
			const vars: Record<string, string> = {
				aspiration: aspiration ? `${aspiration.label}: ${aspiration.pitch}` : '',
				previous: previous?.text ?? '',
				milestones: milestones.map((m) => `- ${m}`).join('\n')
			};
			const prompt = processConditionals(await readPrompt('content_life_chapter'), vars)
				.replace(/\{\{user\}\}/gi, () => userName)
				.replace(/\{\{city\}\}/gi, () => game.cityName)
				.replace(/\{\{when\}\}/gi, () => seasonLabel(game.day).toLowerCase())
				.replace(/\{\{day\}\}/gi, () => String(game.day))
				.replace(/\{\{aspiration\}\}/gi, () => vars.aspiration)
				.replace(/\{\{previous\}\}/gi, () => vars.previous)
				.replace(/\{\{milestones\}\}/gi, () => vars.milestones)
				.replace(/\{\{people\}\}/gi, () => met || '(nobody memorable)')
				.replace(/\{\{feed\}\}/gi, () => feed);

			const settings = await contentLlmSettingsService.getUserSettings(userId);
			const result = await callLlm({
				messages: [{ role: 'user', content: prompt }],
				settings,
				logType: 'content-life_chapter',
				logCharacterName: 'Content LLM'
			});
			const { title, text } = parseChapter(result.content, previous ? undefined : 'The Beginning');
			if (!text) throw new Error('empty chapter');
			const number = (await this.chapters(game.id)).length + 1;
			await db.insert(lifeChapters).values({
				gameId: game.id,
				day: game.day,
				hour: game.hour,
				minute: game.minute,
				title: title || `Chapter ${number}`,
				text,
				reason
			});
			await lifeService.log(game, 'goal', `A new chapter of your story: "${title || `Chapter ${number}`}".`, 'neutral');
		} catch (error) {
			console.error('📖 Life chapter failed:', error instanceof Error ? error.message : error);
		} finally {
			this.inFlight.delete(game.id);
		}
	}
}

/** "Title: …" on the first line, then the chapter. */
export function parseChapter(raw: string, fallbackTitle?: string): { title: string; text: string } {
	const trimmed = raw.trim();
	const match = trimmed.match(/^\**\s*title\s*:\s*(.+?)\**\s*(?:\n|$)/i);
	if (!match) return { title: fallbackTitle ?? '', text: trimmed };
	return { title: match[1].replace(/^["“]|["”]$/g, '').trim(), text: trimmed.slice(match[0].length).trim() };
}

/** Points a relationship level starts at (people.ts). */
function levelMin(id: string): number {
	return RELATIONSHIP_LEVELS.find((l) => l.id === id)?.min ?? Infinity;
}

export function parseIds(json: string): number[] {
	try {
		const ids = JSON.parse(json);
		return Array.isArray(ids) ? ids.filter((n): n is number => typeof n === 'number') : [];
	} catch {
		return [];
	}
}

export const goalsService = new GoalsService();

registerCatchUp('goals', (game, userId) => goalsService.catchUp(game, userId));

