import { randomInt } from 'node:crypto';
import { db } from '../db';
import {
	characters,
	contacts,
	conversations,
	coworkers,
	hackContracts,
	hackLeeches,
	hackOpenings,
	hackTargets,
	hackers,
	socialFollows,
	users
} from '../db/schema';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Game, HackContract, HackOpening, Hacker } from '../db/schema';
import { GameActionError } from './gameActionError';
import { lifeService } from './lifeService';
import { getLocation } from '$lib/game/city';
import { addMinutes } from '$lib/game/clock';
import { absMinutes } from '$lib/game/jobs';
import { handsetName, markKey, personKey, personTier, tierProblem, type Rig, type Tier } from '$lib/game/hacking';
import { MARKS, getMark } from '$lib/game/hackMarks';
import {
	KNOWN_SHARE,
	MARK_SHARE,
	NAMED_CHANCE,
	baitChance,
	baitMinutes,
	baitOpenMinutes,
	getSlip,
	jobSlip,
	makeSlip,
	scanMinutes,
	scannerSlots,
	type SlipId
} from '$lib/game/hackOpenings';
import { seeded } from '$lib/game/news';

/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;
const one = <T>(items: readonly T[]): T => items[randomInt(0, items.length)];

/** The slot of the opening your bait made: beside the scanner's own. */
const BAIT_SLOT = -1;

/** A way in, as the scanner shows it. Who it is stays here when the scanner can't tell. */
export interface OpeningView {
	/** What to connect with: "o:<row id>", or "j:<contract id>" for a paid job. */
	id: string;
	kind: 'person' | 'mark';
	group: 'job' | 'bait' | 'open';
	/** Their name, or what the scanner calls them. */
	name: string;
	/** Whether that's who it is. */
	named: boolean;
	image: string | null;
	/** How you know them, or what the business is; null when you can't tell. */
	about: string | null;
	tier: Tier;
	/** What went wrong, and what it means for the hack. */
	slip: string;
	start: string;
	/** Minutes until it closes; null for a job, open as long as the job is. */
	left: number | null;
	/** Why you can't go in now, or null. */
	problem: string | null;
	/** Days until they let their guard down again (0 = now). */
	wait: number;
	leech: boolean;
	/** They know it was you, the last time. */
	knowsYou: boolean;
	/** The contract it's for. */
	job: { client: string; reward: number; dueDay: number } | null;
}

/** Somebody you could send bait. */
export interface BaitView {
	characterId: number;
	name: string;
	about: string;
	tier: Tier;
	/** Why not now, or null. */
	problem: string | null;
}

/** An opening with who it really is, for connecting. */
export interface Found {
	view: OpeningView;
	key: string;
	characterId: number | null;
	markId: string | null;
	/** Their real name. */
	target: string;
	slip: SlipId;
	openingId: number | null;
	contract: HackContract | null;
}

interface Person {
	id: number;
	name: string;
	/** How you know them, or null for a stranger. */
	about: string | null;
}

/**
 * Blackout's scanner ($lib/game/hackOpenings.ts): the few openings there are
 * right now, that come and go with the game's clock, the ones that come with
 * paid jobs, and the bait you send to make one. `hackService` does the hacking.
 */
class HackOpeningService {
	/** Everyone in the library, with how you know them. */
	private async people(game: Game): Promise<Person[]> {
		const ids = async (rows: Promise<{ id: number }[]>) => new Set((await rows).map((r) => r.id));
		const library = await db.select({ id: characters.id, name: characters.name }).from(characters).where(eq(characters.userId, game.userId)).orderBy(asc(characters.id));
		const [user] = await db.select({ anonymous: users.anonymousStrangers }).from(users).where(eq(users.id, game.userId)).limit(1);
		const phone = await ids(db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id)));
		const work = await ids(
			db
				.select({ id: coworkers.characterId })
				.from(coworkers)
				.where(and(eq(coworkers.gameId, game.id), isNull(coworkers.leftDay)))
		);
		const follow = await ids(
			db
				.select({ id: socialFollows.characterId })
				.from(socialFollows)
				.where(and(eq(socialFollows.gameId, game.id), eq(socialFollows.youFollow, true)))
		);
		const met = await ids(
			db
				.selectDistinct({ id: conversations.characterId })
				.from(conversations)
				.where(and(eq(conversations.gameId, game.id), eq(conversations.isTextThread, false)))
		);
		const been = new Set((await db.select({ key: hackTargets.key }).from(hackTargets).where(eq(hackTargets.gameId, game.id))).map((t) => t.key));
		const about = (id: number) => {
			if (phone.has(id)) return 'In your phone';
			if (met.has(id)) return work.has(id) ? 'Works with you' : "You've met";
			if (follow.has(id)) return 'You follow them on Lens';
			if (been.has(personKey(id))) return "You've been in before";
			// A coworker you've never talked to stays nobody, as elsewhere with anonymous strangers on
			return work.has(id) && !user?.anonymous ? 'Works with you' : null;
		};
		return library.map((c) => ({ ...c, about: about(c.id) }));
	}

	private async been(gameId: number) {
		return new Map((await db.select().from(hackTargets).where(eq(hackTargets.gameId, gameId))).map((t) => [t.key, t]));
	}

	private async contracts(gameId: number): Promise<HackContract[]> {
		return db
			.select()
			.from(hackContracts)
			.where(and(eq(hackContracts.gameId, gameId), eq(hackContracts.state, 'open')))
			.orderBy(asc(hackContracts.id));
	}

	private rows(gameId: number): Promise<HackOpening[]> {
		return db.select().from(hackOpenings).where(eq(hackOpenings.gameId, gameId)).orderBy(asc(hackOpenings.slot));
	}

	/** Bring the scanner up to now: what closed makes room for something else a few hours later. */
	private async settle(game: Game, rig: Rig, people: readonly Person[]): Promise<HackOpening[]> {
		const now = absMinutes(game.day, game.hour, game.minute);
		const rows = await this.rows(game.id);
		const slots = Array.from({ length: scannerSlots(rig.power) }, (_, i) => i);
		const due = slots.filter((slot) => !rows.some((r) => r.slot === slot && r.closesAt > now));
		if (due.length === 0) return rows;

		const been = await this.been(game.id);
		const keyOf = (r: { characterId: number | null; markId: string | null }) => (r.characterId !== null ? personKey(r.characterId) : markKey(r.markId!));
		const taken = new Set([...rows.filter((r) => r.closesAt > now), ...(await this.contracts(game.id))].map(keyOf));
		const everyone = people.map((p) => ({ ...p, tier: personTier(game.id, p.id) })).filter((p) => !tierProblem(p.tier, rig.power, rig.level));
		const marks = MARKS.filter((m) => !tierProblem(m.tier, rig.power, rig.level));

		for (const slot of due) {
			const last = rows.find((r) => r.slot === slot);
			// The first look finds them open already
			let opensAt = last ? last.closesAt + scanMinutes(chance) : now;
			while (true) {
				const { day } = addMinutes(1, 0, 0, opensAt);
				const free = (key: string) => !taken.has(key) && (been.get(key)?.openDay ?? 0) <= day;
				const open = everyone.filter((p) => free(personKey(p.id)));
				const known = open.filter((p) => p.about !== null);
				const strangers = open.filter((p) => p.about === null);
				const businesses = marks.filter((m) => free(markKey(m.id)));
				if (open.length === 0 && businesses.length === 0) break;
				const isMark = open.length === 0 || (businesses.length > 0 && chance() < MARK_SHARE);
				const { slip, placeId, minutes } = makeSlip(isMark ? 'mark' : 'person', opensAt, chance);
				const closesAt = opensAt + minutes;
				// Came and went while you weren't looking
				if (closesAt <= now) {
					opensAt = closesAt + scanMinutes(chance);
					continue;
				}
				const who = isMark ? null : one(strangers.length === 0 || (known.length > 0 && chance() < KNOWN_SHARE) ? known : strangers);
				const markId = isMark ? one(businesses).id : null;
				if (last) await db.delete(hackOpenings).where(eq(hackOpenings.id, last.id));
				// Two looks at once: the first one's stands
				await db
					.insert(hackOpenings)
					.values({ gameId: game.id, slot, characterId: who?.id ?? null, markId, slip, placeId, named: isMark || (who?.about != null && chance() < NAMED_CHANCE), opensAt, closesAt })
					.onConflictDoNothing();
				taken.add(who ? personKey(who.id) : markKey(markId!));
				break;
			}
		}
		return this.rows(game.id);
	}

	/** What the scanner shows now: paid jobs, what your bait caught, and the rest by how soon they close. */
	async list(game: Game, rig: Rig): Promise<Found[]> {
		const now = absMinutes(game.day, game.hour, game.minute);
		const people = await this.people(game);
		const contracts = await this.contracts(game.id);
		const rows = (await this.settle(game, rig, people)).filter(
			(r) =>
				r.opensAt <= now &&
				r.closesAt > now &&
				r.slot < scannerSlots(rig.power) &&
				// Theirs comes with the job
				!contracts.some((c) => (r.characterId !== null ? c.characterId === r.characterId : c.markId === r.markId))
		);
		const been = await this.been(game.id);
		const leeched = new Set((await db.select({ key: hackLeeches.key }).from(hackLeeches).where(eq(hackLeeches.gameId, game.id))).map((l) => l.key));

		const found = (who: { characterId: number | null; markId: string | null }, slipId: string, more: Pick<OpeningView, 'id' | 'group' | 'left' | 'job'> & { named: boolean; placeId: string | null }): Omit<Found, 'openingId' | 'contract'> | null => {
			const slip = getSlip(slipId);
			const mark = getMark(who.markId);
			const person = people.find((p) => p.id === who.characterId);
			if (!slip || (!mark && !person)) return null;
			const kind = mark ? 'mark' : 'person';
			const key = mark ? markKey(mark.id) : personKey(person!.id);
			const tier = mark ? mark.tier : personTier(game.id, person!.id);
			const target = mark ? mark.name : person!.name;
			// Someone you've been into before, you'd know anywhere
			const named = more.named || been.has(key);
			const { placeId, ...rest } = more;
			return {
				key,
				characterId: person?.id ?? null,
				markId: mark?.id ?? null,
				target,
				slip: slip.id,
				view: {
					...rest,
					kind,
					named,
					name: named ? target : handsetName(game.id, person!.id),
					image: null,
					about: !named ? null : mark ? mark.about : (person!.about ?? 'Somebody wants them hacked'),
					tier,
					slip: slip.label[kind]!.replace('{place}', placeId ? getLocation(placeId).name : ''),
					start: slip.start[kind]!,
					problem: tierProblem(tier, rig.power, rig.level),
					wait: Math.max(0, (been.get(key)?.openDay ?? 0) - game.day),
					leech: named && leeched.has(key),
					knowsYou: been.get(key)?.knowsYou ?? false
				}
			};
		};

		const jobs = contracts.flatMap((c): Found[] => {
			const f = found(c, jobSlip(c.markId !== null ? 'mark' : 'person', seeded('hack-job-slip', game.id, c.id)), {
				id: `j:${c.id}`,
				group: 'job',
				left: null,
				job: { client: c.client, reward: c.reward, dueDay: c.dueDay },
				named: true,
				placeId: null
			});
			return f ? [{ ...f, openingId: null, contract: c }] : [];
		});
		const open = [...rows]
			.sort((a, b) => a.closesAt - b.closesAt)
			.flatMap((r): Found[] => {
				const f = found(r, r.slip, { id: `o:${r.id}`, group: r.slot === BAIT_SLOT ? 'bait' : 'open', left: r.closesAt - now, job: null, named: r.named, placeId: r.placeId });
				return f ? [{ ...f, openingId: r.id, contract: null }] : [];
			});
		return this.withPhotos([...jobs, ...open.filter((f) => f.view.group === 'bait'), ...open.filter((f) => f.view.group !== 'bait')]);
	}

	/** Photos of the ones the scanner can name. */
	private async withPhotos(found: Found[]): Promise<Found[]> {
		const ids = found.flatMap((f) => (f.view.named && f.characterId !== null ? [f.characterId] : []));
		if (ids.length === 0) return found;
		const photos = new Map(
			(await db.select({ id: characters.id, thumb: characters.thumbnailData, full: characters.imageData }).from(characters).where(inArray(characters.id, ids))).map((c) => [c.id, c.thumb || c.full || null])
		);
		return found.map((f) => (f.view.named && f.characterId !== null ? { ...f, view: { ...f.view, image: photos.get(f.characterId) ?? null } } : f));
	}

	/** You've used it: it closes, and the scanner looks for something else. */
	async close(game: Game, openingId: number | null): Promise<void> {
		if (openingId === null) return;
		await db
			.update(hackOpenings)
			.set({ closesAt: absMinutes(game.day, game.hour, game.minute) })
			.where(and(eq(hackOpenings.id, openingId), eq(hackOpenings.gameId, game.id)));
	}

	// ── Bait ──

	/** Who you could send bait (people you know), and who has some already. */
	async bait(game: Game, hacker: Hacker, rig: Rig): Promise<{ waiting: string | null; people: BaitView[] }> {
		const people = await this.people(game);
		const contracts = await this.contracts(game.id);
		const been = await this.been(game.id);
		return {
			waiting: people.find((p) => p.id === hacker.baitFor)?.name ?? null,
			people: people
				.filter((p) => p.about !== null)
				.map((p) => {
					const tier = personTier(game.id, p.id);
					const guarded = (been.get(personKey(p.id))?.openDay ?? 0) - game.day;
					const problem = tierProblem(tier, rig.power, rig.level) ?? (contracts.some((c) => c.characterId === p.id) ? 'Open already, for a job' : guarded > 0 ? 'On their guard' : null);
					return { characterId: p.id, name: p.name, about: p.about!, tier, problem };
				})
				.sort((a, b) => a.name.localeCompare(b.name))
		};
	}

	/** Send someone a link. In a few days you know whether they clicked. */
	async sendBait(game: Game, hacker: Hacker, rig: Rig, characterId: number): Promise<{ name: string }> {
		const { waiting, people } = await this.bait(game, hacker, rig);
		if (waiting) throw new GameActionError(`You're still waiting for ${waiting} to click`, 409);
		const now = absMinutes(game.day, game.hour, game.minute);
		if ((await this.rows(game.id)).some((r) => r.slot === BAIT_SLOT && r.closesAt > now)) throw new GameActionError('Use the way in your last bait made first', 409);
		const who = people.find((p) => p.characterId === characterId);
		if (!who) throw new GameActionError("You don't know them", 404);
		if (who.problem) throw new GameActionError(who.problem, 409);
		await db
			.update(hackers)
			.set({ baitFor: characterId, baitDueAt: now + baitMinutes(chance) })
			.where(eq(hackers.gameId, game.id));
		return { name: who.name };
	}

	/** Bait that's been out long enough: they clicked, or they didn't. Part of `hackService`'s catch-up. */
	async settleBait(game: Game, hacker: Hacker, level: number): Promise<void> {
		const now = absMinutes(game.day, game.hour, game.minute);
		if (hacker.baitDueAt === null || hacker.baitDueAt > now) return;
		// Moved first, compare-and-set, so two catch-ups at once can't both answer
		const moved = await db
			.update(hackers)
			.set({ baitFor: null, baitDueAt: null })
			.where(and(eq(hackers.gameId, game.id), eq(hackers.baitDueAt, hacker.baitDueAt)))
			.returning({ gameId: hackers.gameId });
		if (moved.length === 0 || hacker.baitFor === null) return;
		const [who] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, hacker.baitFor)).limit(1);
		if (!who) return;
		if (chance() >= baitChance(personTier(game.id, hacker.baitFor), level)) {
			await lifeService.log(game, 'hack', `${who.name} never clicked your link.`, 'neutral');
			return;
		}
		const closesAt = now + baitOpenMinutes(chance);
		await db.delete(hackOpenings).where(and(eq(hackOpenings.gameId, game.id), eq(hackOpenings.slot, BAIT_SLOT)));
		await db.insert(hackOpenings).values({ gameId: game.id, slot: BAIT_SLOT, characterId: hacker.baitFor, slip: 'link', named: true, opensAt: now, closesAt }).onConflictDoNothing();
		await lifeService.log(game, 'hack', `${who.name} clicked your link. You have a way in for a day.`, 'good');
	}
}

export const hackOpeningService = new HackOpeningService();
