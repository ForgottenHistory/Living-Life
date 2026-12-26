import { randomInt } from 'node:crypto';
import { db } from '../db';
import { characters, coworkers, games, officeLife, workedShifts } from '../db/schema';
import { and, eq, isNull } from 'drizzle-orm';
import type { Game, OfficeLife } from '../db/schema';
import { gameService } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { employmentService, gainSkills } from './employmentService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { peopleService } from './peopleService';
import { lifeService, registerCatchUp } from './lifeService';
import { NEED_MAX, STARVING_AT, spendTime, type TimeSpent } from '$lib/game/needs';
import { MEAL_MINUTES } from '$lib/game/meals';
import { weekdayLabel } from '$lib/game/clock';
import { formatMoney } from '$lib/game/money';
import { skillLabel, skillLevel, type SkillId } from '$lib/game/skills';
import { TWIST_MAX_ODDS, TWIST_MIN_ODDS } from '$lib/game/twists';
import { fromHourIndex, getStock, hourIndex, marketOpen, priceHistory, MARKET_CLOSE } from '$lib/game/stocks';
import {
	LATE_GRACE_MINUTES,
	PERFORMANCE_FULL_SHIFT,
	PERFORMANCE_LATE_PENALTY,
	absMinutes,
	getCareer,
	isDuringShift,
	jobAtRank,
	jobFor,
	payFor,
	shiftMinutes
} from '$lib/game/jobs';
import {
	AUDIT_CHANCE,
	AUDIT_STANDING,
	BOSS_SPOTS,
	CAUGHT_STANDING,
	CAUGHT_TEAM,
	DELEGATE_RANK,
	DELEGATE_TEAM,
	EVENTS_PER_DAY,
	EVENT_CHANCE,
	FINDS,
	FOCUS,
	FOCUS_FATIGUE_SHARE,
	FOCUS_START,
	GOSSIP,
	LUNCH_FROM,
	LUNCH_PRICE,
	LUNCH_UNTIL,
	MEETING_ROUNDS,
	OFFICE_CAREER,
	OFFICE_FIRM,
	OFFICE_ID,
	PITCH_FROM,
	PROJECT_MISSED_STANDING,
	PROJECT_STANDING,
	SEEN_FACTOR,
	STAFF,
	TEAM_FADE,
	TEAM_START,
	TIP_GAP_DAYS,
	TIP_LOOKAHEAD_DAYS,
	TIP_TICKER,
	TRAY_STANDING,
	TRAY_XP,
	actionMinutes,
	bossAt,
	caughtChance,
	clientKey,
	getApproach,
	getFind,
	getProject,
	getStaff,
	leanOn,
	meetingOutcome,
	newProject,
	prepared,
	projectWork,
	sayInMeeting,
	shortName,
	startMeeting,
	tasteOf,
	type Approach,
	type HourTone,
	type Known,
	type Meeting,
	type OfficeAction,
	type OfficeDay,
	type OfficeNote,
	type Project,
	type StaffId
} from '$lib/game/office';
import {
	OFFICE_EVENTS,
	OFFICE_EVENT_XP,
	fillOffice,
	getOfficeEvent,
	type OfficeChoice,
	type OfficeEffects,
	type OfficeOutcome
} from '$lib/game/officeEvents';
import { officeCast, officeStaffIds, type FullCast } from './officeCast';
import { dealTray, markTray, rulesFor, traySeconds } from '$lib/game/officePapers';

const cents = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
/** A random float in [0, 1) from the server's RNG. */
const rng = () => randomInt(0, 1_000_000) / 1_000_000;
const pick = <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
const now = (game: Pick<Game, 'day' | 'hour' | 'minute'>) => absMinutes(game.day, game.hour, game.minute);
const signed = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n * 10) / 10)}`;

/** How many of the last events and projects don't come round again yet. */
const RECENT_EVENTS = 8;
const RECENT_PROJECTS = 3;

const CAREER = getCareer(OFFICE_CAREER)!;

/** The row with its JSON read. Changed in place, then written back by `store`. */
interface Life {
	row: OfficeLife;
	team: number;
	known: Known;
	finds: string[];
	usedFinds: string[];
	flags: string[];
	recentEvents: string[];
	recentProjects: string[];
	project: Project | null;
	landed: number;
	lost: number;
	tipDay: number | null;
	tip: string | null;
	lastTalk: string | null;
	lastDay: number | null;
	today: OfficeDay | null;
	cast: FullCast;
}

function read(row: OfficeLife, cast: FullCast): Life {
	return {
		row,
		cast,
		team: row.team,
		known: JSON.parse(row.known),
		finds: JSON.parse(row.finds),
		usedFinds: JSON.parse(row.usedFinds),
		flags: JSON.parse(row.flags),
		recentEvents: JSON.parse(row.recentEvents),
		recentProjects: JSON.parse(row.recentProjects),
		project: row.project ? JSON.parse(row.project) : null,
		landed: row.landed,
		lost: row.lost,
		tipDay: row.tipDay,
		tip: row.tip,
		lastTalk: row.lastTalk,
		lastDay: row.lastDay,
		today: row.today ? JSON.parse(row.today) : null
	};
}

/** What a finished day came to, for the page. */
export interface OfficeSummary {
	minutes: number;
	earned: number;
	/** Bonuses and the rest, already in your pocket. */
	extra: number;
	lines: string[];
	career: string;
	promotedTo: string | null;
}

/**
 * The office, played ($lib/game/office.ts): a shift an hour at a time. The day
 * lives in `office_life.today`; every hour goes through spendTime as you spend
 * it, and clocking out settles pay, performance and promotion the way
 * employmentService does for any shift. Everything hidden (tastes, what's in a
 * drawer) stays here until you've found it out.
 */
class OfficeService {
	private async life(gameId: number): Promise<Life | null> {
		const [row] = await db.select().from(officeLife).where(eq(officeLife.gameId, gameId)).limit(1);
		return row ? read(row, await officeCast(gameId)) : null;
	}

	/** Write the row back, once: refused if something else changed it since it was read. */
	private async store(life: Life): Promise<void> {
		const { row } = life;
		const [stored] = await db
			.update(officeLife)
			.set({
				team: clamp(Math.round(life.team * 10) / 10),
				known: JSON.stringify(life.known),
				finds: JSON.stringify(life.finds),
				usedFinds: JSON.stringify(life.usedFinds),
				flags: JSON.stringify(life.flags),
				recentEvents: JSON.stringify(life.recentEvents),
				recentProjects: JSON.stringify(life.recentProjects),
				project: life.project ? JSON.stringify(life.project) : null,
				landed: life.landed,
				lost: life.lost,
				tipDay: life.tipDay,
				tip: life.tip,
				lastTalk: life.lastTalk,
				lastDay: life.lastDay,
				today: life.today ? JSON.stringify(life.today) : null,
				step: row.step + 1
			})
			.where(and(eq(officeLife.gameId, row.gameId), eq(officeLife.step, row.step)))
			.returning();
		if (!stored) throw new GameActionError('That moment has passed', 409);
		life.row = stored;
	}

	private async coworkers(game: Game): Promise<{ id: number; name: string }[]> {
		return db
			.select({ id: characters.id, name: characters.name })
			.from(coworkers)
			.innerJoin(characters, eq(characters.id, coworkers.characterId))
			.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, OFFICE_CAREER), isNull(coworkers.leftDay)));
	}

	/**
	 * Give every role nobody has yet to someone from the library, the boss first,
	 * and make them coworkers of yours. Whoever you already share a row of desks
	 * with stays there. Roles left over keep the name in STAFF until the library
	 * has someone for them.
	 */
	private async castStaff(game: Game, userId: number): Promise<void> {
		const ids = await officeStaffIds(game.id);
		const there = await db
			.select({ id: characters.id, name: characters.name })
			.from(coworkers)
			.innerJoin(characters, eq(characters.id, coworkers.characterId))
			.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, OFFICE_CAREER)));
		// A deleted character takes their coworker row with them, and leaves the role open
		const open = STAFF.filter((s) => !there.some((c) => c.id === ids[s.id]));
		if (open.length === 0) return;
		const pool = await db.select({ id: characters.id, name: characters.name }).from(characters).where(eq(characters.userId, userId));
		const order = await peopleService.pickPeople(game.id, userId, pool.length);
		const called = new Set(there.map((c) => shortName(c.name)));
		const found: number[] = [];
		for (const id of order) {
			if (found.length === open.length) break;
			const name = shortName(pool.find((c) => c.id === id)!.name);
			// Two people called the same would be hard to tell apart
			if (there.some((c) => c.id === id) || called.has(name)) continue;
			called.add(name);
			found.push(id);
		}
		if (found.length === 0) return;
		const before = Object.keys(ids).length > 0 ? JSON.stringify(ids) : null;
		found.forEach((id, i) => (ids[open[i].id] = id));
		await db.insert(officeLife).values({ gameId: game.id, team: TEAM_START }).onConflictDoNothing();
		// Once, however many catch-ups run at the same time
		const cast = await db
			.update(officeLife)
			.set({ staff: JSON.stringify(ids) })
			.where(and(eq(officeLife.gameId, game.id), before === null ? isNull(officeLife.staff) : eq(officeLife.staff, before)))
			.returning({ gameId: officeLife.gameId });
		if (cast.length === 0) return;
		for (const characterId of found) {
			await db
				.insert(coworkers)
				.values({ gameId: game.id, characterId, jobId: OFFICE_CAREER, locationId: OFFICE_ID, sinceDay: game.day })
				.onConflictDoNothing();
		}
	}

	/** Their name, or how they look from your desk while you've never spoken (anonymous strangers). */
	private async nameOf(game: Game, userId: number, characterId: number): Promise<string> {
		if (await encounterService.isStranger(game, userId, characterId)) return 'someone from the next desk';
		const [row] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		return row?.name ?? 'someone from the next desk';
	}

	// ── What you see ──

	/** Your office as you know it; null if you don't work there and never played it. */
	async view(game: Game, userId: number) {
		const employed = game.jobId === OFFICE_CAREER;
		const life = await this.life(game.id);
		if (!employed) return null;
		const cast = life?.cast ?? (await officeCast(game.id));
		const known = life?.known ?? {};
		const project = life?.project ?? null;
		const kind = project ? getProject(project.id) : null;
		const day = life?.today ?? null;
		return {
			team: life?.team ?? TEAM_START,
			landed: life?.landed ?? 0,
			lost: life?.lost ?? 0,
			tip: life?.tip && life.tipDay !== null && game.day - life.tipDay <= TIP_LOOKAHEAD_DAYS + 2 ? life.tip : null,
			staff: STAFF.map((s) => ({
				id: s.id,
				name: cast[s.id].name,
				image: cast[s.id].image,
				role: s.role,
				blurb: fillOffice(s.blurb, { cast }),
				known: known[s.id] ?? {},
				finds: (life?.finds ?? []).map(getFind).filter((f) => f?.about === s.id).map((f) => fillOffice(f!.text, { cast }))
			})),
			project:
				project && kind
					? {
							name: kind.name,
							client: kind.client,
							brief: kind.brief,
							prepared: prepared(project),
							dueDay: project.dueDay,
							known: known[clientKey(project)] ?? {}
						}
					: null,
			day: day && life ? await this.dayView(game, userId, life, day) : null
		};
	}

	private async dayView(game: Game, userId: number, life: Life, day: OfficeDay) {
		const boss = bossAt(game.id, game.day, game.hour);
		const event = day.event ? getOfficeEvent(day.event.id) : null;
		const who = day.event?.who ? await this.nameOf(game, userId, day.event.who) : undefined;
		const { cast } = life;
		const staff = await this.coworkers(game);
		const at = now(game);
		const minutes = actionMinutes(at, day.endAt);
		return {
			startedAt: day.startedAt,
			endAt: day.endAt,
			now: at,
			/** Minutes the next thing you do takes. */
			minutes,
			focus: Math.round(day.focus),
			standing: Math.round(day.standing * 10) / 10,
			hours: day.hours,
			note: day.note,
			boss: { spot: boss.spot, line: fillOffice(boss.line, { cast }), label: fillOffice(BOSS_SPOTS[boss.spot].label, { cast }) },
			rules: rulesFor(game.id, day.day, day.rank).map((r) => ({ id: r.id, text: r.text })),
			rank: day.rank,
			event: event
				? {
						id: event.id,
						title: fillOffice(event.title, { who, cast }),
						text: fillOffice(event.text, { who, cast }),
						choices: event.choices
							.filter((c) => !c.needsFind || this.findAbout(life, c.needsFind))
							.map((c) => ({
								id: c.id,
								label: fillOffice(c.label, { who, cast }),
								cost: c.cost ?? 0,
								odds: this.odds(game, c),
								skill: c.odds?.skill ? skillLabel(c.odds.skill) : null
							}))
					}
				: null,
			tray: day.tray,
			meeting: day.meeting ? this.meetingView(life, day.meeting) : null,
			lunch: this.lunchBlocked(game, day),
			lunchWith: await Promise.all(staff.map(async (s) => ({ id: s.id, name: await this.nameOf(game, userId, s.id), role: STAFF.find((r) => cast[r.id].characterId === s.id)?.role ?? null }))),
			canPitch: life.project !== null && (prepared(life.project) >= PITCH_FROM || life.project.dueDay <= game.day),
			delegate: day.rank >= DELEGATE_RANK ? { done: day.delegated } : null,
			cupboard: life.flags.includes('cupboard'),
			caught: {
				slack: caughtChance(boss.spot, life.flags.includes('cupboard')),
				snoop: caughtChance(boss.spot)
			},
			/** Whose drawers there's still something in. */
			drawers: STAFF.map((s) => ({
				id: s.id,
				name: cast[s.id].name,
				role: s.role,
				blocked: s.id === 'voss' && boss.spot === 'office' ? 'Occupied' : this.unfound(life, s.id).length === 0 ? 'Nothing left' : null
			}))
		};
	}

	/** The room as you can read it: support shows in their faces, tastes only once you've learned them. */
	private meetingView(life: Life, meeting: Meeting) {
		return {
			round: Math.min(meeting.round, MEETING_ROUNDS),
			rounds: MEETING_ROUNDS,
			voteAt: meeting.voteAt,
			asker: meeting.asker,
			ask: meeting.ask,
			lastApproach: meeting.lastApproach,
			said: meeting.said,
			seats: meeting.seats.map((s) => ({
				id: s.id,
				name: s.name,
				support: s.support,
				last: s.last,
				known: life.known[s.key] ?? {},
				role: getStaff(s.id)?.role ?? 'The client',
				lean: getStaff(s.id) ? fillOffice(this.findAbout(life, s.id as StaffId)?.text ?? '', { cast: life.cast }) || null : null
			}))
		};
	}

	private lunchBlocked(game: Game, day: OfficeDay): string | null {
		if (day.lunched) return 'Eaten';
		if (game.hour < LUNCH_FROM) return `From ${LUNCH_FROM}:00`;
		if (game.hour >= LUNCH_UNTIL) return 'The canteen has closed';
		if (game.money < LUNCH_PRICE) return "You can't afford it";
		return null;
	}

	// ── Small helpers on what you know ──

	private findAbout(life: Life, id: StaffId) {
		return life.finds.map(getFind).find((f) => f?.about === id) ?? null;
	}
	private unfound(life: Life, id: StaffId) {
		return FINDS.filter((f) => f.about === id && !life.finds.includes(f.id) && !life.usedFinds.includes(f.id));
	}
	private spendFind(life: Life, id: StaffId): void {
		const find = this.findAbout(life, id);
		if (!find) throw new GameActionError("You don't have anything on them", 409);
		life.finds = life.finds.filter((f) => f !== find.id);
		life.usedFinds.push(find.id);
	}
	/** Something in somebody's drawer you didn't know about; null when there's nothing left. */
	private takeFind(life: Life, id: StaffId): string | null {
		const left = this.unfound(life, id);
		if (left.length === 0) return null;
		const find = pick(left);
		life.finds.push(find.id);
		return fillOffice(find.text, { cast: life.cast });
	}
	/** One more thing about somebody's taste, as a sentence; null once you know both. */
	private learnTaste(game: Game, life: Life, key: string, name: string): string | null {
		const known = life.known[key] ?? {};
		const open = (['loves', 'hates'] as const).filter((k) => !known[k]);
		if (open.length === 0) return null;
		const what = open[0] === 'loves' && open.length === 2 && rng() < 0.4 ? 'hates' : open[0];
		const taste = tasteOf(game.id, key)[what];
		life.known[key] = { ...known, [what]: taste };
		return what === 'loves' ? `In meetings, ${name} likes ${getApproach(taste).likes}.` : `In meetings, ${name} can't stand ${getApproach(taste).likes}.`;
	}

	private odds(game: Game, c: OfficeChoice): number | null {
		if (!c.odds) return null;
		const level = c.odds.skill ? skillLevel(game.skills, c.odds.skill) : 0;
		return clamp(c.odds.base + level * (c.odds.perLevel ?? 0), TWIST_MIN_ODDS, TWIST_MAX_ODDS);
	}

	private addXp(day: OfficeDay, skill: SkillId, xp: number): void {
		day.xp[skill] = (day.xp[skill] ?? 0) + xp;
	}

	/** Change the day's standing and focus, and the floor's mood; what changed goes in `changes`. */
	private shift(life: Life, day: OfficeDay, by: { focus?: number; standing?: number; team?: number }, changes: string[]): void {
		if (by.standing) {
			day.standing += by.standing;
			changes.push(`${signed(by.standing)} performance`);
		}
		if (by.team) {
			life.team = clamp(life.team + by.team);
			changes.push(`${signed(by.team)} with the floor`);
		}
		if (by.focus) {
			const before = day.focus;
			day.focus = clamp(day.focus + by.focus);
			if (Math.round(day.focus - before) !== 0) changes.push(`${signed(Math.round(day.focus - before))} focus`);
		}
	}

	/** Your life, the row and the day you're in, or why not. */
	private async atDesk(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const life = await this.life(gameId);
		const day = life?.today;
		if (!life || !day) throw new GameActionError("You're not at your desk", 409);
		if (game.locationId !== OFFICE_ID || game.jobId !== OFFICE_CAREER || now(game) >= day.endAt) {
			throw new GameActionError('Your shift is over', 409);
		}
		return { game, life, day };
	}

	private free(day: OfficeDay): void {
		if (day.event) throw new GameActionError('Something needs dealing with first', 409);
		if (day.tray) throw new GameActionError("You're in the middle of the in-tray", 409);
		if (day.meeting) throw new GameActionError("You're in a meeting", 409);
	}

	// ── The day ──

	/** Clock in. The shift counts as worked from here on, however it goes. */
	async start(gameId: number, userId: number) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const job = jobFor(game);
		if (!job || job.id !== OFFICE_CAREER) throw new GameActionError("You don't work here", 400);
		if (game.locationId !== OFFICE_ID) throw new GameActionError('Your desk is at the office', 400);
		if (!isDuringShift(job, game.day, game.hour)) throw new GameActionError("You're not on shift right now", 409);
		if (game.hunger >= STARVING_AT) throw new GameActionError("You're too hungry to work. Eat something first.", 409);
		if (await employmentService.workedToday(game)) throw new GameActionError("You've already clocked out of today's shift", 409);

		await db.insert(officeLife).values({ gameId, team: TEAM_START }).onConflictDoNothing();
		const life = (await this.life(gameId))!;
		if (life.today) throw new GameActionError("You're already at your desk", 409);
		const at = now(game);
		const late = at - absMinutes(game.day, job.shift.start) > LATE_GRACE_MINUTES;
		const first = life.row.step === 0;
		life.team += (TEAM_START - life.team) * TEAM_FADE;
		const lines: string[] = [];
		if (first) {
			lines.push(
				`Welcome to ${OFFICE_FIRM}. Nobody can tell you what the company does, but there's a desk with your name nearly spelled right on it. Expense claims come through the in-tray. Every few days you pitch a project in the glass room. Your boss is {voss:full}, and {voss:she's|he's|they're} usually closer than you think.`
			);
		} else lines.push(late ? 'You slide into your chair as if you\'d been in it for some time.' : 'You hang up your coat. The monitor hums. So does {basil}.');
		if (!life.project) {
			life.project = newProject(job.rank, game.day, life.recentProjects, rng);
			const kind = getProject(life.project.id);
			lines.push(`There's a new folder on your desk: ${kind.name}, for ${kind.client}. You pitch it by the end of ${weekdayLabel(life.project.dueDay)}.`);
		} else if (life.project.dueDay <= game.day) {
			lines.push(`${getProject(life.project.id).name} is due today. The glass room is booked.`);
		}
		life.today = {
			day: game.day,
			rank: job.rank,
			startedAt: at,
			lastAt: at,
			endAt: absMinutes(game.day, job.shift.end),
			late,
			focus: Math.round(clamp(FOCUS_START - game.fatigue * FOCUS_FATIGUE_SHARE)),
			standing: 0,
			hours: [],
			event: null,
			seen: [],
			tray: null,
			meeting: null,
			note: { title: first ? 'Your first day' : `${weekdayLabel(game.day)} ${game.hour < 12 ? 'morning' : 'afternoon'}`, text: fillOffice(lines.join(' '), { cast: life.cast }), tone: 'neutral', changes: [] },
			lunched: false,
			delegated: false,
			bribes: 0,
			landed: 0,
			xp: {},
			extra: 0
		};
		await this.store(life);
		// The missed-shift catch-up counts this day as worked; the rest is filled in at the end
		await db.insert(workedShifts).values({
			gameId,
			careerId: OFFICE_CAREER,
			rank: job.rank,
			day: game.day,
			hour: game.hour,
			minute: game.minute,
			minutes: 0,
			earned: 0
		});
		return { game, office: await this.view(game, userId) };
	}

	/** An hour of something. The in-tray and a pitch only open here; their hour is spent when they're done. */
	async act(gameId: number, userId: number, action: OfficeAction, target: string | null) {
		const at = await this.atDesk(gameId, userId);
		if (!at) return null;
		const { game, life, day } = at;
		this.free(day);
		if (action !== 'lunch' && game.hunger >= STARVING_AT) throw new GameActionError("You're too hungry to think. Go and have lunch.", 409);
		const boss = bossAt(game.id, game.day, game.hour);
		const changes: string[] = [];

		switch (action) {
			case 'tray': {
				day.tray = { papers: dealTray(rulesFor(game.id, day.day, day.rank), day.rank, rng).map((p) => ({ ...p, signedBy: p.signedBy && fillOffice(p.signedBy, { cast: life.cast }) })), seconds: traySeconds(day.focus) };
				day.note = null;
				await this.store(life);
				return { game, office: await this.view(game, userId) };
			}
			case 'pitch': {
				const project = life.project;
				if (!project) throw new GameActionError("You're not on a project", 409);
				if (prepared(project) < PITCH_FROM && project.dueDay > game.day) throw new GameActionError("You're nowhere near ready", 409);
				day.meeting = startMeeting(game.id, project, life.team, rng, life.cast);
				day.note = null;
				await this.store(life);
				return { game, office: await this.view(game, userId) };
			}
			case 'project': {
				if (!life.project) throw new GameActionError("You're not on a project", 409);
				const before = prepared(life.project);
				life.project.done += projectWork(skillLevel(game.skills, 'logic'), day.focus);
				const after = prepared(life.project);
				const lines = [after >= 100 ? 'It has a beginning, a middle and an appendix. There\'s nothing left to add.' : pick(PROJECT_LINES)];
				const learned = this.readClient(game, life, before, after);
				if (learned) lines.push(learned);
				changes.push(`+${after - before}% ready`);
				this.shift(life, day, { standing: PROJECT_STANDING * (boss.spot === 'floor' ? SEEN_FACTOR : 1), focus: FOCUS.project }, changes);
				return this.pass(game, userId, life, day, 'project', { title: getProject(life.project.id).name, text: lines.join(' '), tone: 'good', changes });
			}
			case 'delegate': {
				if (day.rank < DELEGATE_RANK) throw new GameActionError("You don't have anyone to ask", 409);
				if (day.delegated) throw new GameActionError('They have enough on for today', 409);
				if (!life.project) throw new GameActionError("You're not on a project", 409);
				const before = prepared(life.project);
				day.delegated = true;
				life.project.done += projectWork(skillLevel(game.skills, 'charisma'), 100);
				const after = prepared(life.project);
				const learned = this.readClient(game, life, before, after);
				changes.push(`+${after - before}% ready`);
				this.shift(life, day, { team: DELEGATE_TEAM }, changes);
				return this.pass(game, userId, life, day, 'delegate', {
					title: 'Delegated',
					text: `You call it "an opportunity". Six people look at the opportunity, and then at you. It gets done, though.${learned ? ` ${learned}` : ''}`,
					tone: 'good',
					changes
				});
			}
			case 'breakroom': {
				const text = this.breakRoom(game, life, day);
				this.shift(life, day, { focus: FOCUS.breakroom, team: 2 }, changes);
				return this.pass(game, userId, life, day, 'breakroom', { title: 'By the coffee machine', text, tone: 'neutral', changes });
			}
			case 'slack': {
				const hidden = life.flags.includes('cupboard');
				if (rng() < caughtChance(boss.spot, hidden)) {
					this.shift(life, day, { standing: CAUGHT_STANDING, focus: 12 }, changes);
					return this.pass(game, userId, life, day, 'slack', { title: 'Caught', text: hidden ? 'The cupboard door opens. It\'s {voss}, looking for a stapler, who looks at you, at the camp bed, at the radio. "Stapler," says {voss}. You hand one over.' : pick(CAUGHT_LINES), tone: 'bad', changes });
				}
				this.shift(life, day, { focus: FOCUS.slack }, changes);
				return this.pass(game, userId, life, day, 'slack', { title: hidden ? 'In the supply cupboard' : 'Looking busy', text: hidden ? 'An hour on {basil}\'s camp bed, between the toner and the envelopes, with the radio on low. You come out a new person.' : pick(SLACK_LINES), tone: 'good', changes });
			}
			case 'snoop': {
				const staff = getStaff(target ?? '');
				if (!staff) throw new GameActionError('Whose desk?', 400);
				if (staff.id === 'voss' && boss.spot === 'office') throw new GameActionError('Somebody is sitting at it', 409);
				if (this.unfound(life, staff.id).length === 0) throw new GameActionError("There's nothing left in there", 409);
				if (rng() < caughtChance(boss.spot)) {
					this.shift(life, day, { standing: CAUGHT_STANDING, team: CAUGHT_TEAM, focus: FOCUS.snoop }, changes);
					return this.pass(game, userId, life, day, 'snoop', { title: 'Caught', text: `You've got one arm in ${life.cast[staff.id].short}'s bottom drawer when somebody behind you clears their throat. It's {voss}. You say you were looking for a pen. There's a pen behind your ear.`, tone: 'bad', changes });
				}
				const find = this.takeFind(life, staff.id)!;
				const learned = rng() < 0.4 ? this.learnTaste(game, life, staff.id, life.cast[staff.id].short) : null;
				this.shift(life, day, { focus: FOCUS.snoop }, changes);
				return this.pass(game, userId, life, day, 'snoop', { title: `${life.cast[staff.id].short}'s drawer`, text: `${find}${learned ? ` There are notes from a meeting, too. ${learned}` : ''} You put everything back exactly as it was, and remember it.`, tone: 'good', changes });
			}
			case 'lunch': {
				const blocked = this.lunchBlocked(game, day);
				if (blocked) throw new GameActionError(blocked, 409);
				const staff = target ? (await this.coworkers(game)).find((c) => c.id === Number(target)) : null;
				if (target && !staff) throw new GameActionError("They don't work here", 400);
				day.lunched = true;
				changes.push(`−${formatMoney(LUNCH_PRICE)}`);
				this.shift(life, day, { focus: FOCUS.lunch, team: 1 }, changes);
				const name = staff ? await this.nameOf(game, userId, staff.id) : null;
				return this.pass(
					{ ...game, money: cents(game.money - LUNCH_PRICE) },
					userId, life, day, 'lunch',
					{
						title: 'The canteen',
						text: name
							? `You eat across from ${name}, under a sign that says "Pasta Tuesday" every day of the week. There's still some of the break left, if you feel like talking.`
							: 'It\'s beige, it\'s hot, and there\'s a lot of it. You feel like a person again.',
						tone: 'good',
						changes
					},
					{ lunch: true, withId: staff?.id ?? null }
				);
			}
		}
	}

	/** Working on it, you get to know what the client likes: one thing halfway, the other when it's done. */
	private readClient(game: Game, life: Life, before: number, after: number): string | null {
		const project = life.project!;
		if (!((before < 50 && after >= 50) || (before < 100 && after >= 100))) return null;
		return this.learnTaste(game, life, clientKey(project), getProject(project.id).client);
	}

	/** What there is to hear by the coffee machine: a taste, a word from upstairs, or just talk. */
	private breakRoom(game: Game, life: Life, day: OfficeDay): string {
		const open = life.tipDay === null || game.day - life.tipDay >= TIP_GAP_DAYS;
		// They tell you more when they like you
		const chatty = 0.5 + life.team / 250 + skillLevel(game.skills, 'charisma') * 0.03;
		this.addXp(day, 'charisma', 4);
		if (rng() < chatty) {
			if (open && rng() < 0.35) {
				life.tipDay = game.day;
				life.tip = this.tipFromUpstairs(game);
				return life.tip;
			}
			const learned = [...STAFF].sort(() => rng() - 0.5).map((s) => this.learnTaste(game, life, s.id, life.cast[s.id].short)).find((t) => t !== null);
			if (learned) return `Somebody who was in the last meeting is telling the story again. ${learned}`;
		}
		return pick(GOSSIP);
	}

	/** Someone from the software firm upstairs talks too much. It's true: read off the same prices everybody trades at. */
	private tipFromUpstairs(game: Game): string {
		const stock = getStock(TIP_TICKER)!;
		const from = hourIndex(game.day, game.hour);
		let to = from;
		for (let left = TIP_LOOKAHEAD_DAYS, day = game.day; left > 0; ) {
			day++;
			if (!marketOpen(stock, day, MARKET_CLOSE - 1)) continue;
			left--;
			to = hourIndex(day, MARKET_CLOSE);
		}
		const { prices } = priceHistory(game.id, stock, to);
		const change = prices[to] / prices[from] - 1;
		const when = weekdayLabel(fromHourIndex(to).day);
		const size = Math.abs(change) >= 0.08 ? 'a lot' : 'a bit';
		const intro = `Two people from ${stock.name} upstairs are using your coffee machine because theirs "has opinions".`;
		if (Math.abs(change) < 0.015) return `${intro} One says it'll be a dull week for the share price. ${TIP_TICKER} goes nowhere by the close on ${when}.`;
		return change > 0
			? `${intro} They stop talking when they see you, but not soon enough. ${TIP_TICKER} will be up ${size} by the close on ${when}.`
			: `${intro} One of them has been crying. ${TIP_TICKER} will be down ${size} by the close on ${when}.`;
	}

	/** Hand the pile back: `approved[i]` is your call on claim i. */
	async tray(gameId: number, userId: number, approved: boolean[]) {
		const at = await this.atDesk(gameId, userId);
		if (!at) return null;
		const { game, life, day } = at;
		if (!day.tray) throw new GameActionError("You're not at the in-tray", 409);
		const mark = markTray(day.tray.papers, rulesFor(game.id, day.day, day.rank), approved);
		day.tray = null;
		day.bribes += mark.bribeCount;
		day.extra += mark.bribes;
		this.addXp(day, 'logic', Math.round(TRAY_XP * mark.score));
		const seen = bossAt(game.id, game.day, game.hour).spot === 'floor';
		const bad = mark.wrong > mark.right || mark.right === 0;
		const changes: string[] = [];
		if (mark.bribes > 0) changes.push(`+${formatMoney(mark.bribes)}, unofficially`);
		const standing = bad ? -1 : Math.round(TRAY_STANDING * mark.score * 10) / 10;
		this.shift(life, day, { standing: standing * (seen ? SEEN_FACTOR : 1), focus: FOCUS.tray }, changes);
		const text = [
			`${mark.right} right, ${mark.wrong} wrong.`,
			bad ? '{dolores} comes over in person to give them back to you.' : mark.score >= 1 ? '{dolores} holds one up to the light, and nods. This has never happened before.' : mark.score >= 0.6 ? 'The pile is smaller. Somewhere, a man will not be paid for his fondue.' : 'Some of it even went the right way.',
			seen ? '{voss} was watching the whole time.' : ''
		].filter(Boolean).join(' ');
		return this.pass({ ...game, money: cents(game.money + mark.bribes) }, userId, life, day, 'tray', { title: 'The in-tray', text, tone: bad ? 'bad' : 'good', changes });
	}

	/** Deal with whatever's happened. Takes no time of its own. */
	async event(gameId: number, userId: number, choiceId: string) {
		const at = await this.atDesk(gameId, userId);
		if (!at) return null;
		const { game, life, day } = at;
		const event = day.event ? getOfficeEvent(day.event.id) : null;
		const choice = event?.choices.find((c) => c.id === choiceId);
		if (!event || !choice) throw new GameActionError("That isn't happening any more", 409);
		if (game.money < (choice.cost ?? 0)) throw new GameActionError(`You don't have ${formatMoney(choice.cost ?? 0)}`, 409);
		if (choice.needsFind) this.spendFind(life, choice.needsFind);
		const odds = this.odds(game, choice);
		const worked = odds === null || rng() < odds;
		if (choice.odds?.skill) this.addXp(day, choice.odds.skill, OFFICE_EVENT_XP);
		const outcome: OfficeOutcome = worked ? choice.outcome : (choice.fail ?? choice.outcome);
		const whoId = day.event!.who;
		const who = whoId ? await this.nameOf(game, userId, whoId) : undefined;
		const changes: string[] = [];
		const extra: string[] = [];
		const set = this.apply(game, life, day, outcome.effects ?? {}, choice.cost ?? 0, changes, extra);
		if (outcome.flag && !life.flags.includes(outcome.flag)) life.flags.push(outcome.flag);
		if (event.once) life.flags.push(`done:${event.id}`);
		if (outcome.talk) {
			life.lastTalk = outcome.talk;
			life.lastDay = game.day;
		}
		day.event = null;
		day.note = {
			title: fillOffice(event.title, { who, cast: life.cast }),
			text: [fillOffice(outcome.text, { who, cast: life.cast }), ...extra].join(' '),
			tone: outcome.tone ?? 'neutral',
			changes
		};
		await this.store(life);
		if (whoId && outcome.effects?.points) await peopleService.addPoints(game.id, whoId, outcome.effects.points);
		const [updated] = await db.update(games).set({ ...set, updatedAt: new Date() }).where(eq(games.id, game.id)).returning();
		return { game: updated, office: await this.view(updated, userId) };
	}

	/** An outcome's effects on the day and the floor; returns the columns to set on the life. */
	private apply(game: Game, life: Life, day: OfficeDay, e: OfficeEffects, cost: number, changes: string[], extra: string[]): Partial<Game> {
		const pay = (e.money ?? 0) + (e.payHours ?? 0) * jobAtRank(CAREER, day.rank).hourlyPay;
		const money = cents(Math.max(0, game.money - cost + pay));
		day.extra += cents(money - game.money);
		if (money !== game.money) changes.push(`${money > game.money ? '+' : '−'}${formatMoney(Math.abs(cents(money - game.money)))}`);
		this.shift(life, day, e, changes);
		if (e.project && life.project) {
			const before = prepared(life.project);
			life.project.done += e.project;
			const after = prepared(life.project);
			if (after > before) changes.push(`+${after - before}% ready`);
			const learned = this.readClient(game, life, before, after);
			if (learned) extra.push(learned);
		}
		if (e.find) {
			const find = this.takeFind(life, e.find);
			if (find) extra.push(`And now you know something about ${life.cast[e.find].short}. ${find}`);
		}
		if (e.taste) {
			const learned = this.learnTaste(game, life, e.taste, life.cast[e.taste].short);
			if (learned) extra.push(learned);
		}
		return {
			money,
			hunger: clamp(game.hunger + (e.hunger ?? 0), 0, NEED_MAX),
			fatigue: clamp(game.fatigue + (e.fatigue ?? 0), 0, NEED_MAX)
		};
	}

	/** One round in the glass room: what you say, or something you know about one of them. */
	async meeting(gameId: number, userId: number, move: { approach: Approach } | { lean: string }) {
		const at = await this.atDesk(gameId, userId);
		if (!at) return null;
		const { game, life, day } = at;
		if (!day.meeting) throw new GameActionError("You're not in a meeting", 409);
		let meeting: Meeting;
		if ('lean' in move) {
			const seat = day.meeting.seats.find((s) => s.id === move.lean);
			if (!seat || !getStaff(seat.id)) throw new GameActionError("You don't have anything on them", 409);
			this.spendFind(life, seat.id as StaffId);
			meeting = leanOn(game.id, day.meeting, seat.id, rng);
		} else {
			const level = skillLevel(game.skills, getApproach(move.approach).skill);
			const said = sayInMeeting(game.id, day.meeting, move.approach, level, rng);
			meeting = said.meeting;
			for (const [key, taste] of Object.entries(said.learned)) life.known[key] = { ...life.known[key], ...taste };
			this.addXp(day, getApproach(move.approach).skill, 1);
		}
		if (meeting.votes === null) {
			day.meeting = meeting;
			await this.store(life);
			return { game, office: await this.view(game, userId) };
		}

		// The vote
		const project = life.project!;
		const kind = getProject(project.id);
		const result = meetingOutcome(meeting.votes);
		const bonus = cents(result.bonusHours * jobAtRank(CAREER, project.rank).hourlyPay);
		const changes: string[] = [];
		if (bonus > 0) changes.push(`+${formatMoney(bonus)} bonus`);
		if (result.won) {
			changes.push('Counts as an extra shift');
			life.landed++;
			day.landed++;
		} else life.lost++;
		day.extra += bonus;
		this.addXp(day, 'charisma', result.xp);
		this.shift(life, day, { standing: result.standing, team: result.team, focus: FOCUS.meeting }, changes);
		life.recentProjects = [...life.recentProjects, project.id].slice(-RECENT_PROJECTS);
		delete life.known[clientKey(project)];
		life.lastTalk = result.won
			? `{user} pitched ${kind.name.toLowerCase()} to ${kind.client} and ${meeting.votes === 3 ? 'got every vote in the room' : 'just about got it through'}.`
			: `{user} pitched ${kind.name.toLowerCase()} to ${kind.client} and it went down in flames.`;
		life.lastDay = game.day;
		const votes = meeting.seats.map((s) => `${s.name}: ${s.support >= meeting.voteAt ? 'yes' : 'no'}`).join('. ');
		// The next one's already waiting
		life.project = newProject(day.rank, game.day, life.recentProjects, rng);
		const next = getProject(life.project.id);
		day.meeting = null;
		await lifeService.log(
			game,
			'career',
			result.won ? `Landed ${kind.name.toLowerCase()} at the office. +${formatMoney(bonus)}.` : `Lost ${kind.name.toLowerCase()} at the office.`,
			result.won ? 'good' : 'bad'
		);
		return this.pass({ ...game, money: cents(game.money + bonus) }, userId, life, day, 'pitch', {
			title: result.title,
			text: `${votes}. ${result.won ? (meeting.votes === 3 ? '{voss} closes the folder. "Fine," {voss:she says|he says|they say}, which is a word kept for special occasions.' : 'It isn\'t love, but it\'s a yes. Somebody shakes your hand for slightly too long.') : 'You gather up your slides. One of them has a coffee ring on it that wasn\'t there before.'} There's already a new folder on your desk: ${next.name}, for ${next.client}.`,
			tone: result.won ? 'good' : 'bad',
			changes
		});
	}

	/** Coat on, before the end of the shift. */
	async leave(gameId: number, userId: number) {
		const at = await this.atDesk(gameId, userId);
		if (!at) return null;
		const { game, life, day } = at;
		if (day.tray || day.meeting) throw new GameActionError('Finish what you\'re doing first', 409);
		this.idle(day, now(game));
		return this.finish(game, userId, life, day, null, {});
	}

	/** Time you spent here but not at your desk (talking to someone, waiting about). */
	private idle(day: OfficeDay, until: number): boolean {
		const to = Math.min(until, day.endAt);
		if (to <= day.lastAt) return false;
		day.hours.push({ from: day.lastAt, to, action: 'idle', tone: 'neutral' });
		day.lastAt = to;
		return true;
	}

	/** The hour goes by: the clock and needs move, and maybe something happens. The last one ends the day. */
	private async pass(
		game: Game,
		userId: number,
		life: Life,
		day: OfficeDay,
		action: string,
		note: OfficeNote,
		options: { lunch?: boolean; withId?: number | null } = {}
	) {
		const at = now(game);
		this.idle(day, at);
		// Eating with someone takes the meal; the rest of the break is for talking
		const whole = actionMinutes(at, day.endAt);
		const minutes = options.withId ? Math.min(MEAL_MINUTES, whole) : whole;
		let spent: TimeSpent;
		if (options.lunch) {
			const eating = Math.min(MEAL_MINUTES, minutes);
			const ate = spendTime(game, eating, 'eating');
			spent = minutes > eating ? spendTime({ ...game, ...ate.set }, minutes - eating) : ate;
		} else spent = spendTime(game, minutes);
		day.hours.push({ from: at, to: at + minutes, action, tone: note.tone });
		day.lastAt = at + minutes;
		day.note = { ...note, text: fillOffice(note.text, { cast: life.cast }) };

		if (spent.passedOut !== null || day.lastAt >= day.endAt) return this.finish(game, userId, life, day, spent, { note: day.note });

		if (!options.withId) await this.roll(game, life, day, spent.set.hour);
		await this.store(life);
		const [updated] = await db
			.update(games)
			.set({
				money: game.money,
				...(options.withId
					? { encounterCharacterId: options.withId, encounterApproach: 'situation:office-lunch' as const, encounterActivity: null, encounterConversationId: null }
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		gameService.maybeTextFirst(updated, userId, null);
		const caughtUp = await lifeService.catchUp(updated, userId);
		return { game: caughtUp, office: await this.view(caughtUp, userId), lunchWith: options.withId ?? null };
	}

	/** Whether something happens at the top of the hour. */
	private async roll(game: Game, life: Life, day: OfficeDay, hour: number): Promise<void> {
		if (day.seen.length >= EVENTS_PER_DAY || rng() >= EVENT_CHANCE) return;
		// Somebody from the desks, not one of the people the stories are about
		const roles = STAFF.map((s) => life.cast[s.id].characterId);
		const staff = (await this.coworkers(game)).filter((c) => !roles.includes(c.id));
		const fits = OFFICE_EVENTS.filter(
			(e) =>
				(!e.who || staff.length > 0) &&
				day.rank >= (e.minRank ?? 0) &&
				day.rank <= (e.maxRank ?? Infinity) &&
				hour >= (e.from ?? 0) &&
				hour < (e.until ?? 24) &&
				(!e.needs || life.flags.includes(e.needs)) &&
				(!e.unless || !life.flags.includes(e.unless)) &&
				!life.flags.includes(`done:${e.id}`) &&
				!day.seen.includes(e.id) &&
				!life.recentEvents.includes(e.id)
		);
		if (fits.length === 0) return;
		// A story that has started goes on before anything new, more often than not
		const stories = fits.filter((e) => e.needs);
		const event = stories.length > 0 && rng() < 0.4 ? pick(stories) : pick(fits);
		day.event = { id: event.id, who: event.who ? pick(staff).id : null };
		day.seen.push(event.id);
		life.recentEvents = [...life.recentEvents, event.id].slice(-RECENT_EVENTS);
	}

	/** Clocking out: settle the day, see who's still around, and what it all came to. */
	private async finish(game: Game, userId: number, life: Life, day: OfficeDay, spent: TimeSpent | null, options: { note?: OfficeNote }) {
		const { set, summary } = await this.settle(game, life, day);
		const at = spent?.set ?? { day: game.day, hour: game.hour, minute: game.minute };
		const passedOut = spent?.passedOut ?? null;
		const [updated] = await db
			.update(games)
			.set({
				money: game.money,
				...set,
				// Leaving in the middle of a conversation doesn't end it
				...(passedOut !== null
					? NO_ENCOUNTER
					: spent
						? await encounterService.roll(userId, game.id, OFFICE_ID, `worked:${OFFICE_CAREER}`, at)
						: {}),
				...(spent?.set ?? {}),
				updatedAt: new Date()
			})
			.where(eq(games.id, game.id))
			.returning();
		await employmentService.announcePromotion(updated, summary.promotedTo);
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		if (spent) gameService.maybeTextFirst(updated, userId, passedOut);
		const caughtUp = await lifeService.catchUp(updated, userId);
		return { game: caughtUp, office: await this.view(caughtUp, userId), summary, note: options.note ?? null, passedOut };
	}

	/**
	 * The day's worth: pay for the time you were there, performance for the time
	 * at your desk and everything that happened, claims that come back to bite,
	 * a project nobody saw. Clears the day (once) and returns the columns to set.
	 */
	async settle(game: Game, life: Life, day: OfficeDay): Promise<{ set: Partial<Game>; summary: OfficeSummary }> {
		const job = jobAtRank(CAREER, day.rank);
		const employed = game.jobId === OFFICE_CAREER;
		const minutes = Math.max(0, day.lastAt - day.startedAt);
		const earned = payFor(job, minutes);
		const lines: string[] = [];

		let caught = 0;
		for (let i = 0; i < day.bribes; i++) if (rng() < AUDIT_CHANCE) caught++;
		if (caught > 0) {
			day.standing += AUDIT_STANDING;
			lines.push(fillOffice('{dolores} found a claim you were paid to pass. It\'s in a folder now. The folder has your name on it.', { cast: life.cast }));
		}
		// Quit halfway through the day, it's somebody else's problem
		if (!employed) life.project = null;
		else if (life.project && life.project.dueDay <= day.day) {
			lines.push(this.missProject(life));
			day.standing += PROJECT_MISSED_STANDING;
		}

		// Performance: your time at the desk as a share of a full shift, then the day itself
		const desk = day.hours.filter((h) => h.action !== 'idle').reduce((sum, h) => sum + h.to - h.from, 0);
		const whole = shiftMinutes(job) - (day.late ? 0 : LATE_GRACE_MINUTES);
		const change = Math.round(PERFORMANCE_FULL_SHIFT * Math.min(1, desk / whole) - (day.late ? PERFORMANCE_LATE_PENALTY : 0) + day.standing);
		const reasons = day.late ? ['late'] : [];

		life.today = null;
		await this.store(life);
		await db
			.update(workedShifts)
			.set({ minutes, earned, performanceChange: employed ? change : 0 })
			.where(and(eq(workedShifts.gameId, game.id), eq(workedShifts.careerId, OFFICE_CAREER), eq(workedShifts.day, day.day)));

		const skills = await gainSkills(game, day.xp);
		const money = cents(game.money + earned);
		if (!employed) {
			return { set: { money, skills }, summary: { minutes, earned, extra: cents(day.extra), lines, career: '', promotedTo: null } };
		}
		const end = await employmentService.shiftEnd({ ...game, skills }, CAREER, { minutes, change, reasons, shifts: 1 + day.landed });
		return {
			set: { money, ...end.set },
			summary: { minutes, earned, extra: cents(day.extra), lines, career: end.note, promotedTo: end.promotedTo }
		};
	}

	private missProject(life: Life): string {
		const kind = getProject(life.project!.id);
		life.recentProjects = [...life.recentProjects, life.project!.id].slice(-RECENT_PROJECTS);
		delete life.known[clientKey(life.project!)];
		life.project = null;
		life.lost++;
		return `${kind.name} was due, and nobody pitched it. ${kind.client} sat in the glass room for forty minutes.`;
	}

	/** What fell due while you weren't at your desk (the `office` catch-up). */
	async settleUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		if (game.jobId === OFFICE_CAREER) await this.castStaff(game, userId);
		const life = await this.life(game.id);
		if (!life) return;
		const employed = game.jobId === OFFICE_CAREER;
		const day = life.today;
		if (day) {
			const here = game.locationId === OFFICE_ID && employed;
			// Still here: the time you've spent on something else is on the clock
			const moved = here && this.idle(day, now(game));
			if (here && day.lastAt < day.endAt) {
				if (moved) await this.store(life);
				return;
			}
			const { set, summary } = await this.settle(game, life, day);
			const text = [`Clocked out of the office: ${formatMoney(summary.earned)}.`, summary.career, ...summary.lines].filter(Boolean).join(' ');
			await lifeService.log(game, 'career', text, summary.lines.length > 0 ? 'bad' : 'neutral');
			await employmentService.announcePromotion({ ...game, ...set }, summary.promotedTo);
			return set;
		}
		if (!life.project) return;
		if (!employed) {
			// It's somebody else's problem now
			life.project = null;
			await this.store(life);
			return;
		}
		const over = life.project.dueDay < game.day || (life.project.dueDay === game.day && now(game) >= absMinutes(game.day, jobFor(game)!.shift.end));
		if (!over) return;
		const text = this.missProject(life);
		await this.store(life);
		await lifeService.log(game, 'career', text, 'bad');
		return { jobPerformance: clamp(game.jobPerformance + PROJECT_MISSED_STANDING) };
	}
}

const PROJECT_LINES: readonly string[] = [
	'You make a slide. You make a slide about the slide. It\'s coming together.',
	'Three pages, and one of them is good.',
	'You move a box one pixel to the left, and suddenly the whole thing makes sense.',
	'You find out something true, and have to start the middle again. It\'s better, though.',
	'An hour of real work. You look up and are surprised to find a building around you.'
];
const SLACK_LINES: readonly string[] = [
	'You walk around with a sheet of paper, frowning at it. Nobody stops a person with a sheet of paper.',
	'You read the whole history of the lighthouse with a spreadsheet open next to it. You feel wonderful.',
	'You hold a phone to your ear for forty minutes and say "mm" every so often. It\'s off.',
	'You tidy one drawer, slowly, as if it were a garden.'
];
const CAUGHT_LINES: readonly string[] = [
	'"Is that a lighthouse?" says {voss}, from directly behind you.',
	'You wake up with a paperclip stuck to your face. {voss} is in the chair opposite, and has been there a while. The tea is finished.',
	'You\'re three moves from winning when the reflection in the monitor grows a second head. It\'s {voss}.'
];

export type OfficeView = NonNullable<Awaited<ReturnType<OfficeService['view']>>>;
export type { HourTone };

export const officeService = new OfficeService();

/**
 * A day at the office you walked out on, or talked your way through to the
 * end of: settled for as long as you were there. And a project whose day came
 * and went. Once each (the day and the project are cleared). And whoever's
 * missing on the floor is found (`castStaff`).
 */
registerCatchUp('office', (game, userId) => officeService.settleUp(game, userId));
