import { randomInt } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';
import { db } from '../db';
import {
	characters,
	contacts,
	conversations,
	coworkers,
	hackContracts,
	hackFiles,
	hackLeeches,
	hackSessions,
	hackTargets,
	hackers,
	socialFollows,
	users
} from '../db/schema';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import type { Character, Game, HackContract, HackFile, HackSession, Hacker } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { computerService } from './computerService';
import { contactService } from './contactService';
import { encounterService } from './encounterService';
import { imageTagGenerationService } from './imageTagGenerationService';
import { sdService } from './sdService';
import { sdSettingsService } from './sdSettingsService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { descriptionOf } from './bioService';
import { memoryService } from './memoryService';
import { peopleService } from './peopleService';
import { personaService } from './personaService';
import { reputationService } from './reputationService';
import { textService } from './textService';
import { tieService } from './tieService';
import { underworldService } from './underworldService';
import { processConditionals } from '../llm';
import { readPrompt } from '../prompts';
import { PUMP_GROUPS, groupRep } from '$lib/game/pumpGroups';
import { computerReady, getComputer } from '$lib/game/computer';
import { weekOf } from '$lib/game/finance';
import { addMinutes } from '$lib/game/clock';
import { absMinutes } from '$lib/game/jobs';
import { formatMoney } from '$lib/game/money';
import { spendTime } from '$lib/game/needs';
import { seeded } from '$lib/game/news';
import { relationshipLevel, relationshipLine } from '$lib/game/people';
import { skillLevel } from '$lib/game/skills';
import { ARREST_HEAT, addHeat } from '$lib/game/underworld';
import { ABOUT_YOU_KINDS, KIT, MARK_BULK, PAPERS, PAPER_KINDS, PERSON_BULK, SECRET_KINDS, TIP, bulkListing, personalFile, type SecretKind } from '$lib/game/hackLoot';
import { MARKS, PRACTICE_MARK, getMark, marksToday } from '$lib/game/hackMarks';
import { demand, insiderTip, salePrice, veil } from '$lib/game/undertow';
import {
	BLACKMAIL_HEAT,
	BLACKMAIL_TIMES,
	COOLDOWN_DAYS,
	FILE_VALUE,
	FOUND_OUT_POINTS,
	HACK_HEAT,
	HACK_MINUTES,
	HACK_NOTORIETY,
	HACK_XP,
	LEAK_NOTORIETY,
	LEECH_DAILY,
	LEECH_FOUND_CHANCE,
	NEARBY_PER_DAY,
	NOTICED_HEAT,
	RAID_FINE,
	TRACED_HEAT,
	XP_PER_NODE,
	accountBalance,
	blackmailChance,
	cleanHandle,
	decryptMinutes,
	hackStep,
	hackView,
	hackerRank,
	handsetName,
	noticeChance,
	personTier,
	raidChance,
	rigOf,
	startHack,
	suspectChance,
	tierProblem,
	traceAt,
	type HackLine,
	type HackNews,
	type HackState,
	type HackStep,
	type HackView,
	type LootKind,
	type Rig,
	type SupplyId,
	type Tier,
	type ToolId
} from '$lib/game/hacking';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;
const within = ([min, max]: readonly [number, number]) => Math.round(min + chance() * (max - min));

export const personKey = (characterId: number) => `c:${characterId}`;
export const markKey = (markId: string) => `m:${markId}`;

/** How many of the files you took last count as seen, whoever they were from. */
const LATELY = 8;

/** Subjects the writer of a private file gets to pick from. */
const SUBJECT_CHOICES = 3;

/** Files the Content LLM is on right now, so a page load doesn't ask twice. */
const writing = new Set<number>();

const IMAGES_DIR = 'data/images';

/** Someone or something to hack, as Blackout lists it. */
export interface TargetView {
	key: string;
	characterId: number | null;
	markId: string | null;
	name: string;
	image: string | null;
	/** How you know them, or what the mark is. */
	about: string;
	group: 'job' | 'known' | 'nearby' | 'mark';
	tier: Tier;
	/** Why you can't go in now, or null. */
	problem: string | null;
	/** Days until they let their guard down again (0 = now). */
	wait: number;
	leech: boolean;
	/** They know it was you, the last time. */
	knowsYou: boolean;
	/** The open contract on them. */
	job: { client: string; reward: number; dueDay: number } | null;
}

export interface FileView {
	id: number;
	kind: HackFile['kind'];
	title: string;
	body: string;
	/** Not to be read yet: your computer is still on it, or it's still being written. */
	pending: boolean;
	/** When your computer is done with it, while it isn't. */
	readyAt: { day: number; hour: number; minute: number } | null;
	state: HackFile['state'];
	/** Put away in the Saved list. */
	saved: boolean;
	owner: string | null;
	image: string | null;
	/** A stolen photo's picture; null when it couldn't be made. Undefined for every other file. */
	photo?: string | null;
	characterId: number | null;
	day: number;
	/** What a broker gives for it today; null when it can't be sold (anymore). */
	price: number | null;
	/** What you'd ask them for to keep quiet; null when it isn't that kind of file. */
	ask: number | null;
}

/** How a hack came out, for the debrief. */
export interface Debrief {
	end: 'clean' | 'traced' | 'raided' | 'practice' | 'nothing';
	name: string;
	money: number;
	files: string[];
	leech: boolean;
	reward: number;
	/** What became of the contract. */
	after: string | null;
	noticed: boolean;
	knowsYou: boolean;
	heat: number;
	xp: number;
	levelUp: number | null;
	outcome: string | null;
}

/**
 * Hacking from the home computer ($lib/game/hacking.ts): who's there to hack,
 * the hack under way (its state stays here; the trace runs on the server's
 * clock), what comes of it, and what you do with the files you took.
 * `undertowService` is the market it feeds.
 */
class HackService {
	async hacker(gameId: number): Promise<Hacker | null> {
		const [row] = await db.select().from(hackers).where(eq(hackers.gameId, gameId)).limit(1);
		return row ?? null;
	}

	/** You at your computer with a handle, or why not. Null for no such game. */
	async atRig(gameId: number, userId: number): Promise<{ game: Game; hacker: Hacker } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		computerService.assertAtComputer(game);
		const hacker = await this.hacker(game.id);
		if (!hacker) throw new GameActionError('Pick a handle first', 409);
		return { game, hacker };
	}

	/** Your first time in: the name you go by. Changing it later is free. */
	async setHandle(gameId: number, userId: number, raw: string): Promise<{ handle: string } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		computerService.assertAtComputer(game);
		const handle = cleanHandle(raw);
		if (!handle) throw new GameActionError('Letters, digits, - and _ only', 400);
		await db
			.insert(hackers)
			.values({ gameId: game.id, handle, fedDay: game.day, supplies: JSON.stringify({ smoke: 1 }) })
			.onConflictDoUpdate({ target: hackers.gameId, set: { handle } });
		return { handle };
	}

	private rig(game: Game, hacker: Hacker): Rig {
		return {
			power: getComputer(game.computerId)?.power ?? 1,
			level: skillLevel(game.skills, 'hacking'),
			tools: JSON.parse(hacker.tools) as ToolId[],
			heat: game.heat
		};
	}

	// ── What the page shows ──

	/** Everything Blackout shows; `hacker` is null until you've picked a handle. */
	async view(game: Game, userId: number) {
		const hacker = await this.hacker(game.id);
		if (!hacker) return { hacker: null, targets: [], files: [], leeches: [], session: null };
		const rig = this.rig(game, hacker);
		const session = await this.session(game.id);
		return {
			hacker: {
				handle: hacker.handle,
				wallet: hacker.wallet,
				tools: rig.tools as ToolId[],
				supplies: JSON.parse(hacker.supplies) as Partial<Record<SupplyId, number>>,
				rep: hacker.rep,
				rank: hackerRank(hacker.rep).label,
				hacks: hacker.hacks,
				traced: hacker.traced,
				autoDeleteSold: hacker.autoDeleteSold,
				level: rig.level,
				slots: rigOf(rig.power).slots
			},
			targets: await this.targets(game, userId, rig),
			files: await this.files(game, userId),
			leeches: await this.leeches(game),
			session: session ? hackView(session.state, Date.now() - session.row.startedAt) : null
		};
	}

	/** People you know, a few phones in range today, today's marks, and whoever you have a contract on. */
	private async targets(game: Game, userId: number, rig: Rig): Promise<TargetView[]> {
		const library = await db
			.select({ id: characters.id, name: characters.name, image: characters.thumbnailData, full: characters.imageData })
			.from(characters)
			.where(eq(characters.userId, userId))
			.orderBy(asc(characters.id));
		const [user] = await db.select({ anonymous: users.anonymousStrangers }).from(users).where(eq(users.id, userId)).limit(1);
		const phone = new Set((await db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id))).map((c) => c.id));
		const work = new Set(
			(
				await db
					.select({ id: coworkers.characterId })
					.from(coworkers)
					.where(and(eq(coworkers.gameId, game.id), isNull(coworkers.leftDay)))
			).map((c) => c.id)
		);
		const follow = new Set(
			(
				await db
					.select({ id: socialFollows.characterId })
					.from(socialFollows)
					.where(and(eq(socialFollows.gameId, game.id), eq(socialFollows.youFollow, true)))
			).map((c) => c.id)
		);
		const met = new Set(
			(
				await db
					.selectDistinct({ id: conversations.characterId })
					.from(conversations)
					.where(and(eq(conversations.gameId, game.id), eq(conversations.isTextThread, false)))
			).map((c) => c.id)
		);
		const been = new Map((await db.select().from(hackTargets).where(eq(hackTargets.gameId, game.id))).map((t) => [t.key, t]));
		const leeched = new Set((await db.select({ key: hackLeeches.key }).from(hackLeeches).where(eq(hackLeeches.gameId, game.id))).map((l) => l.key));
		const jobs = await this.openContracts(game.id);

		const common = (key: string, tier: Tier) => ({
			key,
			tier,
			problem: tierProblem(tier, rig.power, rig.level),
			wait: Math.max(0, (been.get(key)?.openDay ?? 0) - game.day),
			leech: leeched.has(key),
			knowsYou: been.get(key)?.knowsYou ?? false
		});
		const jobOf = (c: HackContract | undefined) => (c ? { client: c.client, reward: c.reward, dueDay: c.dueDay } : null);

		const known: TargetView[] = [];
		const strangers: typeof library = [];
		for (const c of library) {
			const job = jobs.find((j) => j.characterId === c.id);
			const about = phone.has(c.id) ? 'In your phone' : work.has(c.id) ? 'Works with you' : met.has(c.id) ? "You've met" : follow.has(c.id) ? 'You follow them on Lens' : been.has(personKey(c.id)) ? "You've been in before" : null;
			if (about === null && !job) {
				strangers.push(c);
				continue;
			}
			// A coworker you've never talked to stays nobody, as elsewhere with anonymous strangers on
			const hidden = !!user?.anonymous && !phone.has(c.id) && !met.has(c.id) && !follow.has(c.id) && !been.has(personKey(c.id)) && !job;
			known.push({
				...common(personKey(c.id), personTier(game.id, c.id)),
				characterId: c.id,
				markId: null,
				name: hidden ? handsetName(game.id, c.id) : c.name,
				image: hidden ? null : c.image || c.full,
				about: about ?? 'Somebody wants them hacked',
				group: job ? 'job' : 'known',
				job: jobOf(job)
			});
		}

		const rand = seeded('hack-nearby', game.id, game.day);
		const nearby = strangers
			.map((c) => ({ c, order: rand() }))
			.sort((a, b) => a.order - b.order)
			.slice(0, NEARBY_PER_DAY)
			.map(({ c }): TargetView => ({
				...common(personKey(c.id), personTier(game.id, c.id)),
				characterId: c.id,
				markId: null,
				name: handsetName(game.id, c.id),
				image: null,
				about: 'A stranger\'s phone, in range today',
				group: 'nearby',
				job: null
			}));

		const today = new Set(marksToday(game.id, game.day).map((m) => m.id));
		const marks = MARKS.filter((m) => today.has(m.id) || jobs.some((j) => j.markId === m.id)).map((m): TargetView => {
			const job = jobs.find((j) => j.markId === m.id);
			return {
				...common(markKey(m.id), m.tier),
				characterId: null,
				markId: m.id,
				name: m.name,
				image: null,
				about: m.about,
				group: job ? 'job' : 'mark',
				job: jobOf(job)
			};
		});
		return [...known, ...nearby, ...marks];
	}

	async openContracts(gameId: number): Promise<HackContract[]> {
		return db
			.select()
			.from(hackContracts)
			.where(and(eq(hackContracts.gameId, gameId), eq(hackContracts.state, 'open')))
			.orderBy(asc(hackContracts.id));
	}

	private async files(game: Game, userId: number): Promise<FileView[]> {
		const rows = await db
			.select({ file: hackFiles, name: characters.name, thumb: characters.thumbnailData, full: characters.imageData })
			.from(hackFiles)
			.leftJoin(characters, eq(characters.id, hackFiles.characterId))
			.where(eq(hackFiles.gameId, game.id))
			.orderBy(desc(hackFiles.id));
		// One the writer was on when the server went down is started again
		for (const { file } of rows) if (file.pending) this.write(game, userId, file);
		const now = absMinutes(game.day, game.hour, game.minute);
		return rows.map(({ file, name, thumb, full }) => {
			const decrypting = file.readyAt > now;
			const pending = file.pending || decrypting;
			return {
				id: file.id,
				kind: file.kind,
				title: file.title,
				// What's in it stays here until it's decrypted
				body: pending ? '' : file.body,
				pending,
				readyAt: decrypting ? addMinutes(1, 0, 0, file.readyAt) : null,
				state: file.state,
				saved: file.saved,
				owner: name ?? getMark(file.markId)?.name ?? null,
				image: thumb || full || null,
				...(file.fileId === 'photo' && !pending ? { photo: file.image } : {}),
				characterId: file.characterId,
				day: file.day,
				price: file.state === 'kept' && file.kind !== 'tip' && !pending ? salePrice(game.id, game.day, file.kind, file.value) : null,
				ask: file.state === 'kept' && file.kind === 'secret' && !pending ? file.value * BLACKMAIL_TIMES : null
			};
		});
	}

	private async leeches(game: Game) {
		const rows = await db
			.select({ leech: hackLeeches, name: characters.name })
			.from(hackLeeches)
			.leftJoin(characters, eq(characters.id, hackLeeches.characterId))
			.where(eq(hackLeeches.gameId, game.id))
			.orderBy(asc(hackLeeches.id));
		return rows.map(({ leech, name }) => ({
			id: leech.id,
			name: name ?? getMark(leech.key.slice(2))?.name ?? 'Unknown',
			daily: leech.daily,
			days: game.day - leech.sinceDay,
			earned: leech.earned
		}));
	}

	// ── The hack ──

	private async session(gameId: number): Promise<{ row: HackSession; state: HackState } | null> {
		const [row] = await db.select().from(hackSessions).where(eq(hackSessions.gameId, gameId)).limit(1);
		return row ? { row, state: { attack: null, attacks: [], ...JSON.parse(row.state) } as HackState } : null;
	}

	/** Connect: the network is laid out and the trace starts. Time passes in the life when you're out again. */
	async start(gameId: number, userId: number, target: { characterId?: number; markId?: string }): Promise<{ session: HackView } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		if (game.encounterConversationId !== null) throw new GameActionError("You're with someone: finish talking first", 409);
		if (await this.session(game.id)) throw new GameActionError("You're already connected somewhere", 409);
		const rig = this.rig(game, hacker);

		const practice = target.markId === PRACTICE_MARK.id;
		// Only who's on the list: people you know, today's phones and marks
		const listed = practice
			? null
			: (await this.targets(game, userId, rig)).find((t) => (target.markId !== undefined ? t.markId === target.markId : t.characterId === target.characterId));
		if (!practice) {
			if (!listed) throw new GameActionError("They're out of reach today", 404);
			if (listed.problem) throw new GameActionError(listed.problem, 409);
			if (listed.wait > 0) throw new GameActionError(`They're on their guard. Try again in ${listed.wait} day${listed.wait === 1 ? '' : 's'}.`, 409);
		}
		const mark = getMark(target.markId);
		const tier = listed?.tier ?? 1;
		const contract = listed
			? (await this.openContracts(game.id)).find((c) => (listed.markId !== null ? c.markId === listed.markId : c.characterId === listed.characterId))
			: undefined;
		const [been] = listed ? await db.select().from(hackTargets).where(and(eq(hackTargets.gameId, game.id), eq(hackTargets.key, listed.key))).limit(1) : [];
		const taken = been?.takenWeek === weekOf(game.day) ? been.taken : 0;
		const state = startHack(
			{
				name: listed?.name ?? PRACTICE_MARK.name,
				tier,
				balance: listed ? Math.max(0, accountBalance(game.id, listed.key, tier, game.day, mark !== null) - taken) : 1000,
				files: mark?.files ?? null,
				rooms: mark?.rooms,
				key: `${game.id}:${listed?.key}`,
				...(await this.whoTheyAre(game, userId, listed)),
				job: contract?.file ?? null,
				practice
			},
			practice ? { ...rig, heat: 0 } : rig,
			chance
		);
		const startedAt = Date.now();
		await db.insert(hackSessions).values({
			gameId: game.id,
			characterId: listed?.characterId ?? null,
			markId: mark?.id ?? null,
			contractId: contract?.id ?? null,
			startedAt,
			state: JSON.stringify(state)
		});
		return { session: hackView(state, 0) };
	}

	/** What a hack is put together from besides the target itself: what you've had before, and whether they know you. */
	private async whoTheyAre(game: Game, userId: number, listed: TargetView | null | undefined): Promise<{ seen?: string[]; you?: string | null; first?: string; photo?: boolean }> {
		if (!listed) return {};
		const rows = await db
			.select({ fileId: hackFiles.fileId, characterId: hackFiles.characterId, markId: hackFiles.markId })
			.from(hackFiles)
			.where(eq(hackFiles.gameId, game.id))
			.orderBy(desc(hackFiles.id));
		const theirs = (r: (typeof rows)[number]) => (listed.markId !== null ? r.markId === listed.markId : r.characterId === listed.characterId);
		// A mark's own papers are numbered, so another mark's say nothing
		const seen = rows.filter((r, i) => theirs(r) || (i < LATELY && !r.fileId?.startsWith('mark:'))).flatMap((r) => (r.fileId ? [r.fileId] : []));
		if (listed.characterId === null) return { seen };
		const you = (await contactService.get(game.id, listed.characterId)) ? (await personaService.getActiveUserInfo(userId)).name.split(/\s+/)[0].toLowerCase().replace(/[^\p{L}\p{N}_-]/gu, '') || 'you' : null;
		const [settings] = await db.select({ hackImages: users.hackImages }).from(users).where(eq(users.id, userId)).limit(1);
		const [character] = await db.select({ imageTags: characters.imageTags }).from(characters).where(eq(characters.id, listed.characterId)).limit(1);
		const photo = !!settings?.hackImages && !!character?.imageTags?.trim();
		return { seen, you, photo, ...(listed.name === handsetName(game.id, listed.characterId) ? { first: 'The owner' } : {}) };
	}

	/**
	 * One command: it's judged on the server's clock. `traced` = they've got
	 * you, and nothing works anymore but `finish`. What the rules refuse comes
	 * back as a line for the terminal rather than an error.
	 */
	async step(gameId: number, userId: number, step: HackStep): Promise<{ session: HackView; lines: HackLine[]; traced: boolean } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		const session = await this.session(game.id);
		if (!session) throw new GameActionError("You're not connected to anything", 409);
		const elapsed = Date.now() - session.row.startedAt;
		if (traceAt(session.state, elapsed) >= 100) return { session: hackView(session.state, elapsed), lines: [], traced: true };

		const supply: SupplyId | null = step.do === 'smoke' || step.do === 'zeroday' || step.do === 'leech' || step.do === 'eject' ? step.do : null;
		const supplies = JSON.parse(hacker.supplies) as Partial<Record<SupplyId, number>>;
		const refuse = (text: string) => ({ session: hackView(session.state, elapsed), lines: [{ text, tone: 'bad' as const }], traced: false });
		if (supply && (supplies[supply] ?? 0) <= 0) return refuse(`${supply}: you have none`);
		if (step.do === 'leech' && !session.state.practice) {
			const running = await db.select({ key: hackLeeches.key }).from(hackLeeches).where(eq(hackLeeches.gameId, game.id));
			const slots = rigOf(session.state.rig.power).slots;
			if (running.some((l) => l.key === this.keyOf(session.row))) return refuse('leech: one of yours is on it already');
			if (running.length >= slots) return refuse(`leech: your computer can only run ${slots}. A better one runs more`);
		}

		const result = hackStep(session.state, step, elapsed, chance);
		if ('error' in result) return refuse(result.error);
		await db.update(hackSessions).set({ state: JSON.stringify(result.state) }).where(eq(hackSessions.gameId, game.id));
		// Practice gives back what you use
		if (result.used && !result.state.practice) {
			await db
				.update(hackers)
				.set({ supplies: JSON.stringify({ ...supplies, [result.used]: (supplies[result.used] ?? 0) - 1 }) })
				.where(eq(hackers.gameId, game.id));
		}
		return { session: hackView(result.state, elapsed), lines: result.lines, traced: traceAt(result.state, elapsed) >= 100 };
	}

	private keyOf(row: Pick<HackSession, 'characterId' | 'markId'>): string {
		return row.characterId !== null ? personKey(row.characterId) : markKey(row.markId ?? '');
	}

	/**
	 * Out again, by choice or because they traced you: the time it took
	 * passes, and what you took is yours (or lost). Traced can bring the
	 * police to your door; out clean, they may still notice later, and someone
	 * who knows you may work out who it was.
	 */
	async finish(gameId: number, userId: number): Promise<(ActionResult & { debrief: Debrief }) | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		const session = await this.session(game.id);
		if (!session) throw new GameActionError("You're not connected to anything", 409);
		// Two clicks at once: only the first counts
		const gone = await db.delete(hackSessions).where(eq(hackSessions.gameId, game.id)).returning({ gameId: hackSessions.gameId });
		if (gone.length === 0) throw new GameActionError("You're not connected to anything", 409);

		const { row, state } = session;
		const traced = traceAt(state, Date.now() - row.startedAt) >= 100;
		const opened = state.nodes.filter((n) => n.open).length;
		const debrief: Debrief = {
			end: 'clean',
			name: state.name,
			money: 0,
			files: [],
			leech: false,
			reward: 0,
			after: null,
			noticed: false,
			knowsYou: false,
			heat: 0,
			xp: 0,
			levelUp: null,
			outcome: null
		};
		if (state.practice) return { game, passedOut: null, debrief: { ...debrief, end: 'practice' } };
		// Backed out before getting anywhere: nothing happened
		if (opened === 0 && !traced) return { game, passedOut: null, debrief: { ...debrief, end: 'nothing' } };

		const { tier } = state;
		const xp = opened * XP_PER_NODE + (traced ? 0 : HACK_XP[tier]);
		const gained = await lifeService.gainSkill(game, 'hacking', xp);
		const spent = spendTime(game, HACK_MINUTES[tier]);
		debrief.xp = xp;
		debrief.levelUp = gained.levelUp;
		// The name you'd see in the feed: a stranger's is on everything they own
		const name = await this.nameOf(row, state.name);
		debrief.name = name;

		if (traced) {
			let heat = HACK_HEAT[tier] + TRACED_HEAT;
			await db.update(hackers).set({ traced: hacker.traced + 1 }).where(eq(hackers.gameId, game.id));
			await this.rememberTarget(game, row, { days: COOLDOWN_DAYS.noticed, money: 0 });
			if (chance() < raidChance(tier, game.heat)) {
				heat += ARREST_HEAT;
				const arrest = await underworldService.arrest(game, spent, RAID_FINE[tier], `breaking into ${name}`);
				// They take the machine apart looking for things, and find the leeches
				const found = await db.delete(hackLeeches).where(eq(hackLeeches.gameId, game.id)).returning({ id: hackLeeches.id });
				const result = await underworldService.finish(
					game,
					userId,
					arrest.spent,
					{ ...arrest.set, money: cents(game.money - arrest.paid), heat: addHeat(game.heat, heat), skills: gained.skills },
					true
				);
				const outcome = `They traced you to your door. ${arrest.outcome}${found.length > 0 ? ' Every leech you had running was found.' : ''}`;
				return { ...result, debrief: { ...debrief, end: 'raided', heat, outcome } };
			}
			await lifeService.log(game, 'hack', `Traced while breaking into ${name}. You pulled the plug and lost everything you'd copied.`, 'bad', spent.set);
			const result = await underworldService.finish(game, userId, spent, { heat: addHeat(game.heat, heat), skills: gained.skills });
			return { ...result, debrief: { ...debrief, end: 'traced', heat } };
		}

		// Out clean
		const { loot } = state;
		let heat = HACK_HEAT[tier];
		let wallet = hacker.wallet + loot.money;
		let rep = hacker.rep + tier;
		const rows = await this.keepFiles(game, row, tier, loot.files.map((f) => f.id).filter((id) => id !== KIT.id), spent.set);
		debrief.money = loot.money;
		debrief.files = rows.map((f) => f.title);
		const supplies = JSON.parse(hacker.supplies) as Partial<Record<SupplyId, number>>;
		if (loot.files.some((f) => f.id === KIT.id)) {
			supplies.smoke = (supplies.smoke ?? 0) + 1;
			debrief.files.push(KIT.title);
		}
		debrief.leech = loot.leech;
		if (loot.leech) {
			await db
				.insert(hackLeeches)
				.values({ gameId: game.id, key: this.keyOf(row), characterId: row.characterId, daily: within(LEECH_DAILY[tier]), sinceDay: spent.set.day })
				.onConflictDoNothing();
		}
		if (loot.objective && row.contractId !== null) {
			const [paid] = await db
				.update(hackContracts)
				.set({ state: 'done' })
				.where(and(eq(hackContracts.id, row.contractId), eq(hackContracts.state, 'open')))
				.returning();
			if (paid) {
				wallet += paid.reward;
				rep += 1;
				debrief.reward = paid.reward;
				debrief.after = paid.after;
				await lifeService.log(game, 'hack', `${paid.client} paid ${veil(paid.reward)} for the job on ${name}. ${paid.after}`, 'good', spent.set);
			}
		}

		const [contact] = row.characterId !== null ? await db.select().from(contacts).where(and(eq(contacts.gameId, game.id), eq(contacts.characterId, row.characterId))).limit(1) : [];
		debrief.noticed = chance() < noticeChance(loot.share, state.wiped, state.rig.tools);
		debrief.knowsYou = debrief.noticed && !!contact && chance() < suspectChance(state.rig.level);
		if (debrief.noticed) heat += NOTICED_HEAT;
		debrief.heat = heat;
		await this.rememberTarget(game, row, {
			days: debrief.noticed ? COOLDOWN_DAYS.noticed : row.characterId !== null ? COOLDOWN_DAYS.person : COOLDOWN_DAYS.mark,
			money: loot.money,
			noticed: debrief.noticed,
			knowsYou: debrief.knowsYou
		});
		await db
			.update(hackers)
			.set({
				wallet: cents(wallet),
				rep,
				supplies: JSON.stringify(supplies),
				hacks: hacker.hacks + 1,
				...(row.markId ? { lastMark: name, lastMarkDay: game.day } : {})
			})
			.where(eq(hackers.gameId, game.id));
		await reputationService.bump(game, 'notoriety', HACK_NOTORIETY[tier], 'a hack');
		const haul = [loot.money > 0 ? veil(loot.money) : '', rows.length > 0 ? `${rows.length} file${rows.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ');
		await lifeService.log(game, 'hack', `Broke into ${name} and got out clean${haul ? ` with ${haul}` : ''}.`, 'good', spent.set);
		for (const group of PUMP_GROUPS.filter((g) => hacker.rep < groupRep(g) && rep >= groupRep(g))) {
			await lifeService.log(game, 'hack', `You made ${group.rank}. ${group.name}, a pump group on Undertow, let you in.`, 'good', spent.set);
		}
		if (debrief.knowsYou) {
			await peopleService.addPoints(game.id, row.characterId!, FOUND_OUT_POINTS);
			await lifeService.log(game, 'hack', `${name} worked out it was you who hacked them.`, 'bad', spent.set);
		}

		const result = await underworldService.finish(game, userId, spent, { heat: addHeat(game.heat, heat), skills: gained.skills });
		for (const file of rows) if (file.pending) this.write(result.game, userId, file);
		if (debrief.noticed && row.characterId !== null) this.post(result.game, userId, row.characterId, debrief.knowsYou ? 'you' : 'hacked', result.game);
		if (debrief.noticed && contact) {
			const missing = loot.money > 0 ? ` and ${formatMoney(loot.money)} is gone from the bank account` : ', and someone went through private files';
			this.tell(
				result.game,
				userId,
				contact.characterId,
				debrief.knowsYou
					? `{{char}} found out somebody hacked them${missing}. {{char}} traced it back and is sure it was {{user}}.`
					: `{{char}} just found out somebody hacked them${missing}. {{char}} has no idea who did it, and is telling {{user}} about it as someone they know.`
			);
		}
		return { ...result, debrief };
	}

	private async nameOf(row: Pick<HackSession, 'characterId' | 'markId'>, fallback: string): Promise<string> {
		if (row.characterId === null) return getMark(row.markId)?.name ?? fallback;
		const [c] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, row.characterId)).limit(1);
		return c?.name ?? fallback;
	}

	/** Note that you've been in: when they open up again, what's gone this week, whether they noticed. */
	private async rememberTarget(
		game: Game,
		row: Pick<HackSession, 'characterId' | 'markId'>,
		what: { days: number; money: number; noticed?: boolean; knowsYou?: boolean }
	): Promise<void> {
		const key = this.keyOf(row);
		const [been] = await db.select().from(hackTargets).where(and(eq(hackTargets.gameId, game.id), eq(hackTargets.key, key))).limit(1);
		const week = weekOf(game.day);
		const set = {
			openDay: game.day + what.days,
			taken: (been?.takenWeek === week ? been.taken : 0) + what.money,
			takenWeek: week,
			...(what.noticed ? { noticedDay: game.day, lost: what.money } : {}),
			...(what.knowsYou ? { knowsYou: true } : {})
		};
		await db
			.insert(hackTargets)
			.values({ gameId: game.id, key, characterId: row.characterId, ...set })
			.onConflictDoUpdate({ target: [hackTargets.gameId, hackTargets.key], set });
	}

	/** They may post about it on Lens, in the background. */
	private post(game: Game, userId: number, characterId: number, news: HackNews, from: { day: number; hour: number; minute: number }): void {
		// Imported when it's needed: importing it up there would change the order the catch-ups run in
		import('./socialService')
			.then(({ socialService }) => socialService.postHack(game, userId, characterId, news, from))
			.catch((error) => console.error('💻 Lens post about a hack failed:', error instanceof Error ? error.message : error));
	}

	/** They text you about it, in the background; without a working LLM they don't. */
	private tell(game: Game, userId: number, characterId: number, what: string): void {
		(async () => {
			try {
				const [c] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
				const user = (await personaService.getActiveUserInfo(userId)).name;
				const happened = what.replace(/\{\{char\}\}/g, () => c?.name ?? 'They').replace(/\{\{user\}\}/g, () => user);
				await textService.textAbout(game, userId, characterId, 'text_twist', { what_happened: happened });
			} catch (error) {
				console.error('💻 Text about a hack failed:', error instanceof Error ? error.message : error);
			}
		})();
	}

	// ── The Vault ──

	/** Put what you copied in the Vault, in line to be decrypted. A person's private files, and a mark's papers that aren't authored, still have to be written. */
	private async keepFiles(
		game: Game,
		row: Pick<HackSession, 'characterId' | 'markId'>,
		tier: Tier,
		ids: string[],
		at: { day: number; hour: number; minute: number }
	): Promise<HackFile[]> {
		if (ids.length === 0) return [];
		const mark = getMark(row.markId);
		const when = { day: at.day, hour: at.hour, minute: at.minute };
		// One at a time, after whatever the computer is still on
		const [last] = await db.select({ readyAt: hackFiles.readyAt }).from(hackFiles).where(eq(hackFiles.gameId, game.id)).orderBy(desc(hackFiles.readyAt)).limit(1);
		const from = Math.max(absMinutes(at.day, at.hour, at.minute), last?.readyAt ?? 0);
		const each = decryptMinutes(tier, getComputer(game.computerId)?.power ?? 1);
		const values = ids.map((id, i) => {
			const base = { gameId: game.id, characterId: row.characterId, markId: row.markId, fileId: id, readyAt: from + each * (i + 1), ...when };
			const worth = (kind: LootKind) => within(FILE_VALUE[kind][tier]);
			if (id === TIP.id) {
				// Never encrypted, and no good to anyone in a day
				const tip = insiderTip(game.id, at.day, at.hour);
				return { ...base, kind: 'tip' as const, title: tip.title, body: tip.text, readyAt: 0 };
			}
			if (id.startsWith('dump')) {
				const piles = mark ? MARK_BULK : PERSON_BULK;
				const pile = piles[id.slice('dump:'.length)] ?? Object.values(piles)[0];
				return { ...base, kind: 'dump' as const, title: pile.title, body: bulkListing(pile, (min, max) => randomInt(min, max + 1)), value: worth('dump') };
			}
			if (id.startsWith('paper:')) return { ...base, kind: 'paper' as const, title: PAPERS[id.slice('paper:'.length)].label, value: worth('paper'), pending: true };
			const paper = mark?.files[Number(id.slice('mark:'.length))];
			if (paper) return { ...base, kind: 'paper' as const, title: paper.title, body: paper.body, secret: paper.secret, value: worth('paper') };
			return { ...base, kind: 'secret' as const, title: personalFile(id).label, value: worth('secret'), pending: true };
		});
		return db.insert(hackFiles).values(values).returning();
	}

	/** What the next file is like (by weight) and about: one subject, or a list of `choices` for the writer to pick from. */
	private dealKind(kinds: readonly SecretKind[], choices = 1): { like: string; subject: string } {
		const all = kinds.flatMap((kind) => Array<SecretKind>(kind.weight).fill(kind));
		const { like, about } = all[randomInt(0, all.length)];
		const left = [...about];
		const dealt = Array.from({ length: Math.min(choices, left.length) }, () => left.splice(randomInt(0, left.length), 1)[0]);
		return { like, subject: choices === 1 ? dealt[0] : dealt.map((subject) => `  - ${subject}`).join('\n') };
	}

	/**
	 * Write a character's private file with the Content LLM, in the background:
	 * who they are, what's between you, who they know, and the secrets you have
	 * already. One of the authored files stands in when it can't.
	 */
	private write(game: Game, userId: number, file: HackFile): void {
		if (file.characterId === null) return this.writePaper(game, userId, file);
		if (writing.has(file.id)) return;
		writing.add(file.id);
		(async () => {
			const fileId = file.fileId ?? 'notes';
			const [character] = await db.select().from(characters).where(eq(characters.id, file.characterId!)).limit(1);
			if (!character) return;
			let secret = '';
			let body = '';
			try {
				const user = (await personaService.getActiveUserInfo(userId)).name;
				const contact = await contactService.get(game.id, character.id);
				const memories = (await memoryService.getMemories(game.id, character.id)).slice(0, 3);
				const known = await db
					.select({ secret: hackFiles.secret })
					.from(hackFiles)
					.where(and(eq(hackFiles.gameId, game.id), eq(hackFiles.characterId, character.id), eq(hackFiles.kind, 'secret'), eq(hackFiles.pending, false)));
				// Strangers have no thoughts about you. Your name stays out of the prompt
				// entirely, or the model makes up a past with you.
				const knowsYou = !!contact || (await encounterService.hasMet(game.id, character.id));
				const barely = knowsYou && (!contact || relationshipLevel(contact.relationship).id === 'acquaintance');
				const values: Record<string, string> = {
					char: character.name,
					user: knowsYou ? user : 'someone',
					city: game.cityName,
					description: descriptionOf(character),
					people: (await tieService.lines(game, character)).join('\n'),
					user_line: contact
						? relationshipLine(contact.relationship, character.name, user)
						: knowsYou
							? `${character.name} has run into ${user} around the city, and hardly knows them.`
							: '',
					memories: memories.map((m) => `- ${m.summary}`).join('\n'),
					known: known.map((k) => `- ${k.secret}`).join('\n'),
					ask: personalFile(fileId).ask,
					barely: barely ? 'yes' : '',
					// A few subjects, so there's one that suits them
					...this.dealKind(fileId === 'about_you' ? ABOUT_YOU_KINDS[barely ? 'barely' : 'known'] : SECRET_KINDS, SUBJECT_CHOICES)
				};
				// Twice: a card's own text has {{char}} and {{user}} in it too
				const fill = (text: string) => text.replace(/\{\{(\w+)\}\}/g, (m, key) => (key in values ? values[key] : m));
				const prompt = fill(fill(processConditionals(await readPrompt('content_hack_file'), values)));
				const settings = await contentLlmSettingsService.getUserSettings(userId);
				const result = await callLlm({ messages: [{ role: 'user', content: prompt }], settings, logType: 'content-hack_file', logCharacterName: character.name });
				const match = result.content.match(/SECRET:\s*(.+?)\s*\n+\s*FILE:\s*\n?([\s\S]+)/i);
				if (!match) throw new Error('The model did not return a secret and a file');
				secret = match[1].trim();
				body = match[2].replace(/^```\w*\n?|```\s*$/g, '').trim();
			} catch (error) {
				console.error(`💻 ${character.name}'s ${fileId} couldn't be written:`, error instanceof Error ? error.message : error);
				const { spare } = personalFile(fileId);
				const chosen = spare[randomInt(0, spare.length)];
				secret = chosen.secret.replace(/\{char\}/g, () => character.name);
				body = chosen.body.replace(/\{char\}/g, () => character.name);
			}
			const image = fileId === 'photo' ? await this.takePhoto(userId, file, character, body, secret) : null;
			await db.update(hackFiles).set({ secret, body, image, pending: false }).where(eq(hackFiles.id, file.id));
		})()
			.catch((error) => console.error('💻 Writing a stolen file failed:', error))
			.finally(() => writing.delete(file.id));
	}

	/**
	 * The picture of a stolen photo, made from what was saved with it: the Image
	 * LLM picks the tags, Stable Diffusion does the rest. Null when either can't.
	 */
	private async takePhoto(userId: number, file: HackFile, character: Character, body: string, secret: string): Promise<string | null> {
		try {
			const baseTags = character.imageTags?.trim() ?? '';
			const tags = await imageTagGenerationService.generateHackPhotoTags({
				userId,
				characterName: character.name,
				baseTags,
				contextualTags: character.contextualTags?.trim() ?? '',
				file: body,
				secret
			});
			if (!tags) throw new Error('The Image LLM chose no tags for it');
			const sd = await sdSettingsService.getUserSettings(userId);
			const result = await sdService.generateImage({
				characterTags: baseTags,
				contextTags: tags,
				settings: sd,
				mainPromptOverride: character.mainPromptOverride || undefined,
				negativePrompt: character.negativePromptOverride?.trim() || sd.negativePrompt
			});
			if (!result.success || !result.imageBuffer) throw new Error(result.error || 'Stable Diffusion returned no image');
			await fs.mkdir(IMAGES_DIR, { recursive: true });
			const filename = `hack_${file.id}_${Date.now()}.png`;
			await fs.writeFile(path.join(IMAGES_DIR, filename), result.imageBuffer);
			return `/api/images/${filename}`;
		} catch (error) {
			console.error(`💻 ${character.name}'s photo couldn't be made:`, error instanceof Error ? error.message : error);
			return null;
		}
	}

	/** Write one of a mark's papers with the Content LLM, in the background, or take the spare one. */
	private writePaper(game: Game, userId: number, file: HackFile): void {
		const mark = getMark(file.markId);
		const paper = PAPERS[file.fileId?.slice('paper:'.length) ?? ''];
		if (writing.has(file.id) || !mark || !paper) return;
		writing.add(file.id);
		(async () => {
			let body = paper.spare;
			try {
				const had = await db
					.select({ title: hackFiles.title, body: hackFiles.body })
					.from(hackFiles)
					.where(and(eq(hackFiles.gameId, game.id), eq(hackFiles.markId, mark.id), eq(hackFiles.kind, 'paper'), eq(hackFiles.pending, false)));
				const values: Record<string, string> = {
					place: mark.name,
					about: mark.about,
					city: game.cityName,
					known: [...mark.files, ...had].map((f) => `${f.title}:\n${f.body}`).join('\n\n'),
					ask: paper.ask,
					...this.dealKind(PAPER_KINDS)
				};
				const prompt = processConditionals(await readPrompt('content_hack_paper'), values).replace(/\{\{(\w+)\}\}/g, (m, key) => (key in values ? values[key] : m));
				const settings = await contentLlmSettingsService.getUserSettings(userId);
				const result = await callLlm({ messages: [{ role: 'user', content: prompt }], settings, logType: 'content-hack_paper', logCharacterName: mark.name });
				const written = result.content.match(/FILE:\s*\n?([\s\S]+)/i)?.[1].replace(/^```\w*\n?|```\s*$/g, '').trim();
				if (!written) throw new Error('The model did not return a file');
				body = written;
			} catch (error) {
				console.error(`💻 A paper from ${mark.name} couldn't be written:`, error instanceof Error ? error.message : error);
			}
			await db.update(hackFiles).set({ body, pending: false }).where(eq(hackFiles.id, file.id));
		})()
			.catch((error) => console.error('💻 Writing a stolen paper failed:', error))
			.finally(() => writing.delete(file.id));
	}

	/**
	 * What you do with a file: sell it to a broker on Undertow, put a secret
	 * online, ask its owner for money, put it away or delete it. No time passes.
	 */
	async useFile(gameId: number, userId: number, fileId: number, use: string): Promise<{ outcome: string } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		const { game, hacker } = at;
		const [file] = await db.select().from(hackFiles).where(and(eq(hackFiles.id, fileId), eq(hackFiles.gameId, game.id))).limit(1);
		if (!file) throw new GameActionError('No such file', 404);
		if (use === 'delete') {
			await db.delete(hackFiles).where(eq(hackFiles.id, file.id));
			return { outcome: 'Deleted. Nobody will ever know, except you.' };
		}
		if (use === 'save' || use === 'unsave') {
			await db.update(hackFiles).set({ saved: use === 'save' }).where(eq(hackFiles.id, file.id));
			return { outcome: use === 'save' ? 'Saved.' : 'Back with the other files.' };
		}
		if (file.pending || file.readyAt > absMinutes(game.day, game.hour, game.minute)) throw new GameActionError("It's still being decrypted", 409);
		if (file.state !== 'kept') throw new GameActionError("You've already used it", 409);
		const settle = async (state: HackFile['state']) => {
			const done = await db
				.update(hackFiles)
				.set({ state, stateDay: game.day })
				.where(and(eq(hackFiles.id, file.id), eq(hackFiles.state, 'kept')))
				.returning({ id: hackFiles.id });
			if (done.length === 0) throw new GameActionError("You've already used it", 409);
		};
		const pay = (amount: number) =>
			db.update(hackers).set({ wallet: cents(hacker.wallet + amount) }).where(eq(hackers.gameId, game.id));

		if (use === 'sell') {
			if (file.kind === 'tip') throw new GameActionError('Nobody pays for a tip twice', 400);
			await settle('sold');
			const price = salePrice(game.id, game.day, file.kind, file.value);
			await pay(price);
			if (hacker.autoDeleteSold && !file.saved) await db.delete(hackFiles).where(eq(hackFiles.id, file.id));
			return { outcome: `${demand(game.id, game.day, file.kind).buyer} paid ${veil(price)}.` };
		}
		if (file.kind !== 'secret' || file.characterId === null) throw new GameActionError("There's nobody to use that on", 400);
		const characterId = file.characterId;
		const name = await this.nameOf(file, 'Someone');
		const contact = await contactService.get(game.id, characterId);

		if (use === 'leak') {
			await settle('leaked');
			await reputationService.bump(game, 'notoriety', LEAK_NOTORIETY, 'leaked a secret');
			const outcome = `You put it online, and by evening everyone had read it. ${file.secret}`;
			await lifeService.log(game, 'hack', `${name}'s secret is all over the city. ${file.secret}`, 'neutral');
			this.post(game, userId, characterId, 'leaked', game);
			if (contact) this.tell(game, userId, characterId, `Someone anonymous put {{char}}'s secret online and everyone has seen it: ${file.secret} {{char}} doesn't know who did it.`);
			return { outcome };
		}
		if (use === 'blackmail') {
			const ask = file.value * BLACKMAIL_TIMES;
			if (chance() < blackmailChance(skillLevel(game.skills, 'hacking'))) {
				await settle('paid');
				await pay(ask);
				await lifeService.log(game, 'hack', `${name} paid ${veil(ask)} to keep a secret.`, 'good');
				return { outcome: `${name} paid ${veil(ask)} within the hour. There was no message with it, and they don't know it was you.` };
			}
			await settle('refused');
			await underworldService.addHeat(game, BLACKMAIL_HEAT);
			const knows = !!contact && chance() < suspectChance(skillLevel(game.skills, 'hacking'));
			if (knows) {
				await peopleService.addPoints(game.id, characterId, FOUND_OUT_POINTS);
				await db
					.insert(hackTargets)
					.values({ gameId: game.id, key: personKey(characterId), characterId, openDay: game.day + COOLDOWN_DAYS.noticed, noticedDay: game.day, knowsYou: true })
					.onConflictDoUpdate({ target: [hackTargets.gameId, hackTargets.key], set: { noticedDay: game.day, knowsYou: true } });
				this.tell(game, userId, characterId, `Someone tried to blackmail {{char}} over a secret (${file.secret}). {{char}} went to the police instead, and has worked out that it was {{user}}.`);
			}
			await lifeService.log(game, 'hack', knows ? `${name} wouldn't pay, went to the police, and knows it was you.` : `${name} wouldn't pay, and went to the police.`, 'bad');
			return { outcome: knows ? `${name} wouldn't pay. The police have the message, and ${name} knows how you write.` : `${name} wouldn't pay. The police have the message now, but not your name.` };
		}
		throw new GameActionError('No such thing to do with it', 400);
	}

	/** Delete every file you've sold, except the saved ones. No time passes. */
	async clearSold(gameId: number, userId: number): Promise<{ ok: true } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		await db.delete(hackFiles).where(and(eq(hackFiles.gameId, at.game.id), eq(hackFiles.state, 'sold'), eq(hackFiles.saved, false)));
		return { ok: true };
	}

	/** Whether files are deleted as soon as they're sold (the ones sold before stay). No time passes. */
	async setAutoDelete(gameId: number, userId: number, on: boolean): Promise<{ ok: true } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		await db.update(hackers).set({ autoDeleteSold: on }).where(eq(hackers.gameId, at.game.id));
		return { ok: true };
	}

	/** Take a leech off before somebody finds it. */
	async pullLeech(gameId: number, userId: number, leechId: number): Promise<{ ok: true } | null> {
		const at = await this.atRig(gameId, userId);
		if (!at) return null;
		await db.delete(hackLeeches).where(and(eq(hackLeeches.id, leechId), eq(hackLeeches.gameId, at.game.id)));
		return { ok: true };
	}

	// ── Catch-up ──

	/**
	 * A hack you walked away from ends badly by itself, and each day that
	 * passed the leeches your computer can run feed, or are found.
	 */
	async catchUp(game: Game): Promise<Partial<Game> | void> {
		const hacker = await this.hacker(game.id);
		if (!hacker) return;
		let heat = game.heat;

		const session = await this.session(game.id);
		if (session && traceAt(session.state, Date.now() - session.row.startedAt) >= 100) {
			const gone = await db.delete(hackSessions).where(eq(hackSessions.gameId, game.id)).returning({ gameId: hackSessions.gameId });
			if (gone.length > 0 && !session.state.practice) {
				const { tier } = session.state;
				heat = addHeat(heat, HACK_HEAT[tier] + TRACED_HEAT);
				await db.update(hackers).set({ traced: hacker.traced + 1 }).where(eq(hackers.gameId, game.id));
				await this.rememberTarget(game, session.row, { days: COOLDOWN_DAYS.noticed, money: 0 });
				await lifeService.log(game, 'hack', `You left a line open to ${await this.nameOf(session.row, session.state.name)}, and they traced it.`, 'bad');
			}
		}

		if (hacker.fedDay < game.day) {
			// Moved first, compare-and-set, so two catch-ups at once can't both feed
			const moved = await db
				.update(hackers)
				.set({ fedDay: game.day })
				.where(and(eq(hackers.gameId, game.id), eq(hackers.fedDay, hacker.fedDay)))
				.returning({ gameId: hackers.gameId });
			if (moved.length > 0 && computerReady(game)) {
				const fed = await this.feed(game, hacker);
				if (fed.earned > 0) await db.update(hackers).set({ wallet: cents(hacker.wallet + fed.earned) }).where(eq(hackers.gameId, game.id));
				heat = addHeat(heat, fed.found * NOTICED_HEAT);
			}
		}
		return heat !== game.heat ? { heat } : undefined;
	}

	private async feed(game: Game, hacker: Hacker): Promise<{ earned: number; found: number }> {
		const slots = rigOf(getComputer(game.computerId)?.power ?? 1).slots;
		const rows = (await db.select().from(hackLeeches).where(eq(hackLeeches.gameId, game.id)).orderBy(asc(hackLeeches.id))).slice(0, slots);
		let earned = 0;
		let found = 0;
		for (const leech of rows) {
			let made = 0;
			for (let day = Math.max(hacker.fedDay, leech.sinceDay) + 1; day <= game.day; day++) {
				if (chance() < LEECH_FOUND_CHANCE) {
					found++;
					const target = { characterId: leech.characterId, markId: leech.characterId === null ? leech.key.slice(2) : null };
					await db.delete(hackLeeches).where(eq(hackLeeches.id, leech.id));
					await this.rememberTarget({ ...game, day }, target, { days: COOLDOWN_DAYS.noticed, money: 0, noticed: true });
					await lifeService.log(game, 'hack', `The leech on ${await this.nameOf(target, 'an account')} was found. It made you ${veil(leech.earned + made)}.`, 'bad', { day, hour: 9, minute: 0 });
					break;
				}
				made += leech.daily;
			}
			earned += made;
			if (made > 0) await db.update(hackLeeches).set({ earned: leech.earned + made }).where(eq(hackLeeches.id, leech.id));
		}
		return { earned, found };
	}

	/** The day each target you've been at opens up again, by its key. */
	async openDays(gameId: number): Promise<Map<string, number>> {
		const rows = await db.select({ key: hackTargets.key, openDay: hackTargets.openDay }).from(hackTargets).where(eq(hackTargets.gameId, gameId));
		return new Map(rows.map((r) => [r.key, r.openDay]));
	}

	/** The names of people in your phone with how careful they are, for Undertow's jobs. */
	async knownPeople(game: Game): Promise<{ id: number; name: string; tier: Tier }[]> {
		const rows = await db
			.select({ id: characters.id, name: characters.name })
			.from(contacts)
			.innerJoin(characters, eq(characters.id, contacts.characterId))
			.where(eq(contacts.gameId, game.id))
			.orderBy(asc(characters.id));
		return rows.map((c) => ({ ...c, tier: personTier(game.id, c.id) }));
	}
}

export const hackService = new HackService();

export type HackAppView = Awaited<ReturnType<HackService['view']>>;

registerCatchUp('hacking', (game) => hackService.catchUp(game));
