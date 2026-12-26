import { randomInt } from 'node:crypto';
import { db } from '../db';
import { characters, contacts, conversations, coworkers, games, heists, rivals } from '../db/schema';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Game, Heist } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { officeStaffIds } from './officeCast';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { peopleService } from './peopleService';
import { reputationService } from './reputationService';
import { rivalService } from './rivalService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { personaService } from './personaService';
import { readPrompt } from '../prompts';
import { spendTime, type TimeSpent } from '$lib/game/needs';
import { MINUTES_PER_DAY, minutesUntilWake, weekdayLabel } from '$lib/game/clock';
import { formatMoney } from '$lib/game/money';
import { getLocation } from '$lib/game/city';
import { getCareer } from '$lib/game/jobs';
import { travelMinutes } from '$lib/game/transport';
import { relationshipLevel } from '$lib/game/people';
import {
	ARREST_HEAT,
	ARREST_STANDING,
	BOOKING_MINUTES,
	CARD_FINE,
	CARD_HEAT,
	CARD_MINUTES,
	CARD_STAKES,
	CASE_MINUTES,
	CELL_MIN_MINUTES,
	CELL_RELEASE_HOUR,
	CELL_SLEEP_QUALITY,
	CREW_BUST_POINTS,
	CREW_MIN_RELATIONSHIP,
	CREW_NO_SHOW_POINTS,
	CREW_WIN_POINTS,
	HEAT_DECAY_PER_DAY,
	HEAT_TOO_HOT,
	HEAT_WATCHED,
	HEIST_BUST_NOTORIETY,
	HEIST_BUST_RECORD,
	HEIST_BUST_STANDING,
	HEIST_CREW_SHARE,
	HEIST_GEAR,
	HEIST_HEAT,
	HEIST_JAIL_DAYS,
	HEIST_LOCATION_ID,
	HEIST_MAX_CREW,
	HEIST_MINUTES,
	HEIST_NOTORIETY,
	HEIST_PITCH_AFTER,
	HEIST_START_HOUR,
	HEIST_TAKE,
	JAIL_RELEASE_NEEDS,
	NOTORIETY_TIERS,
	POLICE_STOP_CHANCE,
	POLICE_STOP_STANDING,
	RIVAL_AFTER_DAY,
	RIVAL_BEATEN_NOTORIETY,
	RIVAL_BEATEN_STANDING,
	RIVAL_JABS,
	RIVAL_JAB_CHANCE,
	RIVAL_JAB_PERFORMANCE,
	STANDING_TIERS,
	STATION_LOCATION_ID,
	addHeat,
	canCaseAt,
	cardRaidChance,
	cardWinChance,
	catchChance,
	fixerHere,
	gearFor,
	getShadyJob,
	heatLevel,
	heistChance,
	heistWindowOver,
	inHeistWindow,
	jobMinutes,
	nextTier,
	notorietyOf,
	notorietyTier,
	standingOf,
	standingTier,
	tierOf,
	SHADY_JOBS
} from '$lib/game/underworld';

const cents = (n: number) => Math.round(n * 100) / 100;
/** A random float in [0, 1) from the server's RNG. */
const chance = () => randomInt(0, 1_000_000) / 1_000_000;

type Moment = { day: number; hour: number; minute: number };

/** `hour` on day `d`, unless that's still ahead of the game's clock (then now). */
function stampOn(game: Moment, d: number, hour: number): Moment {
	if (d < game.day || (d === game.day && hour <= game.hour)) return { day: d, hour, minute: 0 };
	return { day: game.day, hour: game.hour, minute: game.minute };
}

/** What the city page shows of the darker side. */
export interface UnderworldView {
	fixerHere: boolean;
	jobs: { id: string; title: string; pitch: string; pay: number; minutes: number; risk: number; locked: boolean; afterJobs: number }[];
	cards: { stakes: readonly number[]; win: number; raid: number; minutes: number };
	heat: number;
	heatLabel: string;
	heatTone: 'fine' | 'mild' | 'moderate' | 'pressing' | 'critical';
	tooHot: boolean;
	record: number;
	shadyJobs: number;
	standing: { value: number; tier: string; next: { label: string; min: number } | null };
	notoriety: { value: number; tier: string; next: { label: string; min: number } | null };
	rival: { name: string | null; kind: 'promotion' | 'standing'; place: string | null; resolved: boolean; how: string | null } | null;
	heist: {
		state: Heist['state'];
		casedTimes: number;
		gear: number;
		crew: { characterId: number; name: string }[];
		nightDay: number | null;
		chance: number;
		canCaseNow: boolean;
		inWindow: boolean;
		take: number | null;
	} | null;
	crewChoices: { characterId: number; name: string; image: string | null; relationship: number; level: string }[];
	gear: typeof HEIST_GEAR;
}

/**
 * The darker side ($lib/game/underworld.ts): the fixer's jobs and the
 * back-room card game at night in the bar and the club, getting caught,
 * police heat, the casino heist, reputation and your rival. Every
 * clock-moving action goes through spendTime and ends like the others.
 */
class UnderworldService {
	/** The game, if you can deal with the fixer: there, at night, not with someone. */
	private async atFixer(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (!fixerHere(game.locationId, game.hour)) throw new GameActionError('The fixer only does business late at night at The Low Light or The Brass Monkey', 409);
		this.assertAlone(game);
		return game;
	}

	private assertAlone(game: Game): void {
		if (game.encounterConversationId !== null) throw new GameActionError("You're with someone: finish talking first", 409);
	}

	/**
	 * The shared end of a clock-moving action: write `set` with the time
	 * spent; roll an encounter here unless you passed out or `clear` (an
	 * arrest, the heist); the usual background work; the caught-up game.
	 * Hacking and Undertow's parcels end the same way.
	 */
	async finish(game: Game, userId: number, spent: TimeSpent, set: Partial<Game>, clear = false): Promise<ActionResult> {
		const end = { ...spent.set, ...set };
		const encounter =
			spent.passedOut === null && !clear
				? await encounterService.roll(userId, game.id, end.locationId ?? game.locationId, 'waited', spent.set)
				: NO_ENCOUNTER;
		const [updated] = await db
			.update(games)
			.set({ ...encounter, ...end, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		memoryService.summariseEnded(game.id, userId);
		textService.missedMeetups(game.id, userId);
		if (!clear) gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/** Heat from something that takes no time (a blackmail gone wrong, evidence mislaid). */
	async addHeat(game: Game, amount: number): Promise<void> {
		await db.update(games).set({ heat: addHeat(game.heat, amount), updatedAt: new Date() }).where(eq(games.id, game.id));
	}

	/**
	 * Caught, after `spent` (the job's time): a fine, a record, heat. A first
	 * offence you can pay for is booked and let go after BOOKING_MINUTES;
	 * otherwise it's a night in the cell (asleep, badly) until
	 * CELL_RELEASE_HOUR. Either way you walk out of the station. Returns the
	 * time spent in all and the columns to set.
	 */
	async arrest(game: Game, spent: TimeSpent, fine: number, what: string) {
		const after = { ...game, ...spent.set };
		const firstAndCanPay = game.criminalRecord === 0 && game.money >= fine;
		const paid = Math.min(game.money, fine);
		const held = firstAndCanPay
			? spendTime(after, BOOKING_MINUTES)
			: spendTime(after, Math.max(minutesUntilWake(after.hour, after.minute, CELL_RELEASE_HOUR), CELL_MIN_MINUTES), 'asleep', CELL_SLEEP_QUALITY);
		const outcome = firstAndCanPay
			? `Caught ${what}. Booked at Central Precinct, fined ${formatMoney(paid)} and let go with a warning.`
			: `Caught ${what}. Fined ${formatMoney(paid)} and a night in the cells at Central Precinct.`;
		await lifeService.log(game, 'underworld', outcome, 'bad', spent.set);
		await reputationService.bump(game, 'standing', ARREST_STANDING, 'arrested');
		return {
			outcome,
			paid,
			spent: { set: { ...held.set, locationId: held.passedOut === null ? STATION_LOCATION_ID : held.set.locationId }, passedOut: held.passedOut },
			set: { criminalRecord: game.criminalRecord + 1 }
		};
	}

	/**
	 * One of the fixer's jobs (SHADY_JOBS): its time (a round trip across
	 * town on top for a delivery), then the risk is thrown. Clean: paid, heat
	 * and skills up. Caught: no pay, fined, maybe a night inside. Not when
	 * you're too hot (HEAT_TOO_HOT). The fifth job brings the heist pitch.
	 */
	async doJob(gameId: number, userId: number, jobId: string): Promise<(ActionResult & { outcome: string; caught: boolean; earned: number }) | null> {
		const game = await this.atFixer(gameId, userId);
		if (!game) return null;
		const job = getShadyJob(jobId);
		if (!job) throw new GameActionError('No such job', 400);
		if (game.shadyJobs < job.afterJobs) throw new GameActionError(`The fixer doesn't trust you with that yet (${job.afterJobs} jobs first)`, 409);
		if (game.heat >= HEAT_TOO_HOT) throw new GameActionError("The fixer won't touch you: you're too hot right now. Lie low for a few days.", 409);

		const minutes = jobMinutes(job, travelMinutes(game));
		const spent = spendTime(game, minutes);
		const caught = chance() < catchChance(job, game);
		const heat = addHeat(game.heat, job.heat + (caught ? ARREST_HEAT : 0));
		// Doing the job toughens you up a little either way
		const skill = job.skills[0];
		const gained = await lifeService.gainSkill(game, skill, Math.round(minutes / 10));

		let result: ActionResult;
		let outcome: string;
		let earned = 0;
		if (caught) {
			const arrest = await this.arrest(game, spent, job.fine, `on a job for the fixer (${job.title.toLowerCase()})`);
			outcome = arrest.outcome;
			result = await this.finish(
				game,
				userId,
				arrest.spent,
				{ ...arrest.set, money: cents(game.money - arrest.paid), heat, skills: gained.skills, shadyJobs: game.shadyJobs + 1 },
				true
			);
		} else {
			earned = job.pay;
			outcome = `${job.title}: done, no trouble. The fixer slid you ${formatMoney(earned)}.`;
			await lifeService.log(game, 'underworld', outcome, 'good', spent.set);
			result = await this.finish(game, userId, spent, {
				money: cents(game.money + earned),
				heat,
				skills: gained.skills,
				shadyJobs: game.shadyJobs + 1
			});
		}
		await this.maybePitch(result.game);
		return { ...result, outcome, caught, earned };
	}

	/** Once you've done enough jobs, the fixer pitches the casino heist (once per life). */
	private async maybePitch(game: Game): Promise<void> {
		if (game.shadyJobs < HEIST_PITCH_AFTER) return;
		const made = await db.insert(heists).values({ gameId: game.id, pitchedDay: game.day }).onConflictDoNothing().returning();
		if (made.length === 0) return;
		await lifeService.log(
			game,
			'underworld',
			`The fixer leans in: "The vault under the Gilded Ace. Case it at night, get proper gear, bring people you trust, pick a night." The heist is on the table.`,
			'neutral'
		);
	}

	/**
	 * A hand at the back-room table: CARD_MINUTES, the pot (even money) with a
	 * chance from charisma and logic, a small risk of a police raid.
	 */
	async playCards(gameId: number, userId: number, stake: number): Promise<(ActionResult & { outcome: string; won: boolean; caught: boolean; delta: number }) | null> {
		const game = await this.atFixer(gameId, userId);
		if (!game) return null;
		if (!CARD_STAKES.includes(stake)) throw new GameActionError('Pick one of the stakes on the table', 400);
		if (game.money < stake) throw new GameActionError(`You need ${formatMoney(stake)} to sit down`, 409);

		const spent = spendTime(game, CARD_MINUTES);
		const heat = addHeat(game.heat, CARD_HEAT);
		const xp = await lifeService.gainSkill(game, 'charisma', Math.round(CARD_MINUTES / 15));
		if (chance() < cardRaidChance(game.heat)) {
			// The stake on the table is gone with the raid
			const after = { ...game, money: cents(game.money - stake) };
			const arrest = await this.arrest(after, spent, CARD_FINE, 'in a raid on the back-room card game');
			const result = await this.finish(
				game,
				userId,
				arrest.spent,
				{ ...arrest.set, money: cents(after.money - arrest.paid), heat: addHeat(heat, ARREST_HEAT), skills: xp.skills },
				true
			);
			return { ...result, outcome: arrest.outcome, won: false, caught: true, delta: -stake - arrest.paid };
		}
		const won = chance() < cardWinChance(game.skills);
		const delta = won ? stake : -stake;
		const outcome = won
			? `You took the pot in the back room: +${formatMoney(stake)}.`
			: `The back-room table cleaned you out: −${formatMoney(stake)}.`;
		const result = await this.finish(game, userId, spent, { money: cents(game.money + delta), heat, skills: xp.skills });
		return { ...result, outcome, won, caught: false, delta };
	}

	private async heist(gameId: number): Promise<Heist | null> {
		const [row] = await db.select().from(heists).where(eq(heists.gameId, gameId)).limit(1);
		return row ?? null;
	}

	private async planning(game: Game): Promise<Heist> {
		const heist = await this.heist(game.id);
		if (!heist) throw new GameActionError('There is no heist on the table', 409);
		if (heist.state !== 'planning') throw new GameActionError("The heist is over", 409);
		return heist;
	}

	/** Gear for the heist, from the fixer (no time). Buying the better kit replaces the basic one. */
	async buyGear(gameId: number, userId: number, tier: number): Promise<{ game: Game } | null> {
		const game = await this.atFixer(gameId, userId);
		if (!game) return null;
		const heist = await this.planning(game);
		const gear = gearFor(tier);
		if (!gear) throw new GameActionError('No such kit', 400);
		if (heist.gear >= tier) throw new GameActionError('You already have that', 409);
		if (game.money < gear.price) throw new GameActionError(`It's ${formatMoney(gear.price)}`, 409);
		await db.update(heists).set({ gear: tier }).where(eq(heists.gameId, game.id));
		const [updated] = await db
			.update(games)
			.set({ money: cents(game.money - gear.price), updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		await lifeService.log(game, 'underworld', `Bought the ${gear.label.toLowerCase()} from the fixer for ${formatMoney(gear.price)}.`, 'neutral');
		return { game: updated };
	}

	/** Case the casino: at the Gilded Ace, at night, CASE_MINUTES watching. Each time helps a little less. */
	async caseCasino(gameId: number, userId: number): Promise<(ActionResult & { casedTimes: number }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const heist = await this.planning(game);
		if (game.locationId !== HEIST_LOCATION_ID) throw new GameActionError(`You need to be at ${getLocation(HEIST_LOCATION_ID).name}`, 400);
		if (!canCaseAt(game.hour)) throw new GameActionError('Case it at night, while the floor is busy (from 22:00)', 409);
		this.assertAlone(game);
		const spent = spendTime(game, CASE_MINUTES);
		const xp = await lifeService.gainSkill(game, 'logic', Math.round(CASE_MINUTES / 15));
		await db.update(heists).set({ casedTimes: heist.casedTimes + 1 }).where(eq(heists.gameId, game.id));
		await lifeService.log(
			game,
			'underworld',
			heist.casedTimes === 0
				? 'Cased the Gilded Ace: the cameras, the cage, the staff door by the cocktail bar.'
				: 'Cased the Gilded Ace again: the guards change at three.',
			'neutral',
			spent.set
		);
		const result = await this.finish(game, userId, spent, { skills: xp.skills });
		return { ...result, casedTimes: heist.casedTimes + 1 };
	}

	/**
	 * Plan it: the crew (contacts at Friend or better, up to HEIST_MAX_CREW)
	 * and the night (today or later; the window opens at HEIST_START_HOUR).
	 * No time. Planning again replaces the plan.
	 */
	async plan(gameId: number, userId: number, crew: number[], nightDay: number): Promise<{ game: Game } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		await this.planning(game);
		if (!Number.isInteger(nightDay) || nightDay < game.day || heistWindowOver(nightDay, game.day, game.hour)) {
			throw new GameActionError('Pick a night that is still ahead', 400);
		}
		const ids = [...new Set(crew)].filter((id) => Number.isInteger(id));
		if (ids.length > HEIST_MAX_CREW) throw new GameActionError(`At most ${HEIST_MAX_CREW} can come along`, 400);
		if (ids.length > 0) {
			const rows = await db
				.select({ characterId: contacts.characterId, relationship: contacts.relationship })
				.from(contacts)
				.where(and(eq(contacts.gameId, game.id), inArray(contacts.characterId, ids)));
			if (rows.length !== ids.length || rows.some((r) => r.relationship < CREW_MIN_RELATIONSHIP)) {
				throw new GameActionError('Only friends in your phone will do this with you', 409);
			}
		}
		await db.update(heists).set({ crew: JSON.stringify(ids), nightDay }).where(eq(heists.gameId, game.id));
		await lifeService.log(
			game,
			'underworld',
			`Heist planned for ${nightDay === game.day ? 'tonight' : `${weekdayLabel(nightDay)} night`}, from ${String(HEIST_START_HOUR).padStart(2, '0')}:00${ids.length > 0 ? `, with a crew of ${ids.length}` : ', alone'}.`,
			'neutral'
		);
		return { game };
	}

	private async crewOf(gameId: number, heist: Heist) {
		const ids: number[] = JSON.parse(heist.crew);
		if (ids.length === 0) return [];
		return db
			.select({ characterId: contacts.characterId, relationship: contacts.relationship, name: characters.name })
			.from(contacts)
			.innerJoin(characters, eq(characters.id, contacts.characterId))
			.where(and(eq(contacts.gameId, gameId), inArray(contacts.characterId, ids)));
	}

	/**
	 * Pull it: at the casino, in the planned night's window, cased and with
	 * gear. HEIST_MINUTES, then the chance (heistChance) is thrown. Success:
	 * the take less the crew's cuts, heat and notoriety, the crew closer.
	 * Busted: HEIST_JAIL_DAYS inside (rent keeps falling due), a record,
	 * and the crew turns on you.
	 */
	async pull(gameId: number, userId: number): Promise<(ActionResult & { success: boolean; outcome: string; take: number }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const heist = await this.planning(game);
		if (game.locationId !== HEIST_LOCATION_ID) throw new GameActionError(`You need to be at ${getLocation(HEIST_LOCATION_ID).name}`, 400);
		if (heist.nightDay === null || !inHeistWindow(heist.nightDay, game.day, game.hour)) throw new GameActionError("Tonight isn't the night you planned", 409);
		if (heist.casedTimes === 0) throw new GameActionError('Case the place first', 409);
		if (heist.gear === 0) throw new GameActionError('You need gear first', 409);
		this.assertAlone(game);

		const crew = await this.crewOf(game.id, heist);
		const odds = heistChance(heist, crew.map((c) => c.relationship), game);
		const success = chance() < odds;
		const names = crew.map((c) => c.name);
		const withCrew = names.length > 0 ? ` with ${names.join(', ')}` : ' alone';
		const spent = spendTime(game, HEIST_MINUTES);

		if (success) {
			const take = Math.round(HEIST_TAKE.min + chance() * (HEIST_TAKE.max - HEIST_TAKE.min));
			const yours = Math.round(take * (1 - HEIST_CREW_SHARE * crew.length));
			for (const c of crew) await peopleService.addPoints(game.id, c.characterId, CREW_WIN_POINTS);
			await db.update(heists).set({ state: 'done', endedDay: spent.set.day, take }).where(eq(heists.gameId, game.id));
			await reputationService.bump(game, 'notoriety', HEIST_NOTORIETY, 'pulled off the heist');
			const outcome = `You hit the Gilded Ace vault${withCrew} and walked out clean. ${formatMoney(take)} in the bags; your share is ${formatMoney(yours)}.`;
			await lifeService.log(game, 'underworld', outcome, 'good', spent.set);
			this.tell(game, userId, true, names, take);
			const result = await this.finish(game, userId, spent, { money: cents(game.money + yours), heat: addHeat(game.heat, HEIST_HEAT) }, true);
			return { ...result, success, outcome, take: yours };
		}

		// Busted: days inside, let out at the station in the morning. The clock
		// goes through spendTime (asleep: no passing out); you were fed in there,
		// so needs come out at JAIL_RELEASE_NEEDS rather than starved.
		const after = { ...game, ...spent.set };
		const jail = spendTime(after, HEIST_JAIL_DAYS * MINUTES_PER_DAY + minutesUntilWake(after.hour, after.minute, CELL_RELEASE_HOUR), 'asleep', CELL_SLEEP_QUALITY);
		for (const c of crew) await peopleService.addPoints(game.id, c.characterId, CREW_BUST_POINTS);
		await db.update(heists).set({ state: 'busted', endedDay: spent.set.day }).where(eq(heists.gameId, game.id));
		await reputationService.bump(game, 'notoriety', HEIST_BUST_NOTORIETY, 'busted on the heist');
		await reputationService.bump(game, 'standing', HEIST_BUST_STANDING, 'busted on the heist');
		const outcome = `${names.length > 0 ? `The heist with ${names.join(', ')}` : 'The heist'} went wrong: alarms, then the police. ${HEIST_JAIL_DAYS} days inside.${names.length > 0 ? ` ${names.join(' and ')} won't forgive you soon.` : ''}`;
		await lifeService.log(game, 'underworld', outcome, 'bad', spent.set);
		this.tell(game, userId, false, names, 0);
		const result = await this.finish(
			game,
			userId,
			{ set: { ...jail.set, ...JAIL_RELEASE_NEEDS, locationId: STATION_LOCATION_ID }, passedOut: null },
			{ criminalRecord: game.criminalRecord + HEIST_BUST_RECORD, heat: addHeat(game.heat, HEIST_HEAT) },
			true
		);
		return { ...result, success, outcome, take: 0 };
	}

	/**
	 * The night told as a short story by the Content LLM, into the feed. In the
	 * background and optional: without a working LLM it's only logged.
	 */
	private tell(game: Game, userId: number, success: boolean, crew: string[], take: number): void {
		(async () => {
			try {
				const userName = (await personaService.getActiveUserInfo(userId)).name;
				const prompt = (await readPrompt('content_heist_story'))
					.replace(/\{\{user\}\}/gi, () => userName)
					.replace(/\{\{city\}\}/gi, () => game.cityName)
					.replace(/\{\{crew\}\}/gi, () => (crew.length > 0 ? crew.join(', ') : 'nobody: they went alone'))
					.replace(/\{\{outcome\}\}/gi, () => (success ? `it worked: ${formatMoney(take)} taken` : 'it went wrong and they were arrested'));
				const settings = await contentLlmSettingsService.getUserSettings(userId);
				const result = await callLlm({ messages: [{ role: 'user', content: prompt }], settings, logType: 'content-heist_story', logCharacterName: 'Content LLM' });
				const text = result.content.trim();
				if (text) await lifeService.log(game, 'underworld', text, success ? 'good' : 'bad');
			} catch (error) {
				console.error('🎲 Heist story failed:', error instanceof Error ? error.message : error);
			}
		})();
	}

	/** Everything the city page shows. */
	async view(game: Game, userId: number): Promise<UnderworldView> {
		const here = fixerHere(game.locationId, game.hour);
		const level = heatLevel(game.heat);
		const standing = standingOf(game);
		const notoriety = notorietyOf(game);
		const nextS = nextTier(STANDING_TIERS, standing);
		const nextN = nextTier(NOTORIETY_TIERS, notoriety);

		const rivalRow = await rivalService.get(game.id);
		let rival: UnderworldView['rival'] = null;
		if (rivalRow) {
			const [c] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, rivalRow.characterId)).limit(1);
			const stranger = await encounterService.isStranger(game, userId, rivalRow.characterId);
			const career = getCareer(rivalRow.jobId);
			rival = {
				name: stranger ? null : (c?.name ?? null),
				kind: rivalRow.kind,
				place: career ? getLocation(career.locationId).name : null,
				resolved: rivalRow.resolvedDay !== null,
				how: rivalRow.resolvedHow
			};
		}

		const row = await this.heist(game.id);
		let heist: UnderworldView['heist'] = null;
		if (row) {
			const crew = await this.crewOf(game.id, row);
			heist = {
				state: row.state,
				casedTimes: row.casedTimes,
				gear: row.gear,
				crew: crew.map((c) => ({ characterId: c.characterId, name: c.name })),
				nightDay: row.nightDay,
				chance: heistChance(row, crew.map((c) => c.relationship), game),
				canCaseNow: row.state === 'planning' && game.locationId === HEIST_LOCATION_ID && canCaseAt(game.hour),
				inWindow: row.nightDay !== null && inHeistWindow(row.nightDay, game.day, game.hour),
				take: row.take
			};
		}

		const friends = row?.state === 'planning'
			? await db
					.select({ characterId: contacts.characterId, relationship: contacts.relationship, name: characters.name, thumb: characters.thumbnailData, image: characters.imageData })
					.from(contacts)
					.innerJoin(characters, eq(characters.id, contacts.characterId))
					.where(eq(contacts.gameId, game.id))
			: [];

		return {
			fixerHere: here,
			jobs: SHADY_JOBS.map((j) => ({
				id: j.id,
				title: j.title,
				pitch: j.pitch,
				pay: j.pay,
				minutes: jobMinutes(j, travelMinutes(game)),
				risk: catchChance(j, game),
				locked: game.shadyJobs < j.afterJobs,
				afterJobs: j.afterJobs
			})),
			cards: { stakes: CARD_STAKES, win: cardWinChance(game.skills), raid: cardRaidChance(game.heat), minutes: CARD_MINUTES },
			heat: game.heat,
			heatLabel: level.label,
			heatTone: level.tone,
			tooHot: game.heat >= HEAT_TOO_HOT,
			record: game.criminalRecord,
			shadyJobs: game.shadyJobs,
			standing: { value: standing, tier: standingTier(game).label, next: nextS ? { label: nextS.label, min: nextS.min } : null },
			notoriety: { value: notoriety, tier: notorietyTier(game).label, next: nextN ? { label: nextN.label, min: nextN.min } : null },
			rival,
			heist,
			crewChoices: friends
				.filter((f) => f.relationship >= CREW_MIN_RELATIONSHIP)
				.map((f) => ({ characterId: f.characterId, name: f.name, image: f.thumb || f.image, relationship: f.relationship, level: relationshipLevel(f.relationship).label })),
			gear: HEIST_GEAR
		};
	}
}

export const underworldService = new UnderworldService();

/**
 * Heat cools by HEAT_DECAY_PER_DAY each day. While you're watched
 * (HEAT_WATCHED), each day may bring a police stop: a feed line and a little
 * standing. heatDay is the "done up to".
 */
registerCatchUp('heat', async (game) => {
	if (game.heatDay >= game.day) return;
	let heat = game.heat;
	for (let d = game.heatDay + 1; d <= game.day; d++) {
		if (heat >= HEAT_WATCHED && chance() < POLICE_STOP_CHANCE) {
			await lifeService.log(
				game,
				'underworld',
				'Two detectives stopped you in the street and asked where you were the other night. Nothing stuck, but people saw.',
				'bad',
				stampOn(game, d, 14)
			);
			await reputationService.bump(game, 'standing', POLICE_STOP_STANDING, 'police stop');
		}
		heat = addHeat(heat, -HEAT_DECAY_PER_DAY);
	}
	return { heat, heatDay: game.day };
});

/** A heist night that passed without you: the crew waited, and the plan's off. */
registerCatchUp('heist', async (game) => {
	const [heist] = await db.select().from(heists).where(eq(heists.gameId, game.id)).limit(1);
	if (!heist || heist.state !== 'planning' || heist.nightDay === null) return;
	if (!heistWindowOver(heist.nightDay, game.day, game.hour)) return;
	const cleared = await db
		.update(heists)
		.set({ nightDay: null })
		.where(and(eq(heists.gameId, game.id), eq(heists.nightDay, heist.nightDay)))
		.returning();
	if (cleared.length === 0) return;
	const ids: number[] = JSON.parse(heist.crew);
	for (const id of ids) await peopleService.addPoints(game.id, id, CREW_NO_SHOW_POINTS);
	await lifeService.log(
		game,
		'underworld',
		ids.length > 0 ? 'You never showed for the heist. The crew waited outside the Gilded Ace half the night. Plan another night.' : 'The heist night came and went without you. Plan another.',
		'bad',
		{ day: heist.nightDay + 1, hour: 4, minute: 0 }
	);
});

/**
 * Your rival: picked once, from RIVAL_AFTER_DAY (a current coworker if you
 * have a job: the same promotion; else someone you've met who isn't a friend),
 * then one-ups you now and then, until you beat them.
 */
registerCatchUp('rival', async (game, userId) => {
	let rival = await rivalService.get(game.id);
	const nameOf = async (characterId: number, fallback: string) => {
		if (await encounterService.isStranger(game, userId, characterId)) return fallback;
		const [c] = await db.select({ name: characters.name }).from(characters).where(eq(characters.id, characterId)).limit(1);
		return c?.name ?? fallback;
	};

	if (!rival) {
		if (game.day < RIVAL_AFTER_DAY) return;
		let pick: { characterId: number; kind: 'promotion' | 'standing' } | null = null;
		if (game.jobId) {
			const staff = await db
				.select({ characterId: coworkers.characterId })
				.from(coworkers)
				.where(and(eq(coworkers.gameId, game.id), eq(coworkers.jobId, game.jobId), isNull(coworkers.leftDay)));
			// Your boss isn't after the same promotion
			const { voss: boss } = await officeStaffIds(game.id);
			const peers = staff.filter((s) => s.characterId !== boss);
			if (peers.length > 0) pick = { characterId: peers[randomInt(0, peers.length)].characterId, kind: 'promotion' };
		}
		if (!pick) {
			const met = await db
				.selectDistinct({ characterId: conversations.characterId })
				.from(conversations)
				.where(and(eq(conversations.gameId, game.id), eq(conversations.isTextThread, false)));
			const friends = new Set(
				(await db.select().from(contacts).where(eq(contacts.gameId, game.id)))
					.filter((c) => c.relationship >= CREW_MIN_RELATIONSHIP)
					.map((c) => c.characterId)
			);
			const pool = met.map((m) => m.characterId).filter((id): id is number => id !== null && !friends.has(id));
			if (pool.length > 0) pick = { characterId: pool[randomInt(0, pool.length)], kind: 'standing' };
		}
		if (!pick) return;
		const made = await db
			.insert(rivals)
			.values({
				gameId: game.id,
				characterId: pick.characterId,
				kind: pick.kind,
				jobId: pick.kind === 'promotion' ? game.jobId : null,
				rankAtStart: game.jobRank,
				sinceDay: game.day,
				jabDay: game.day
			})
			.onConflictDoNothing()
			.returning();
		if (made.length === 0) return;
		rival = made[0];
		const name = await nameOf(rival.characterId, pick.kind === 'promotion' ? 'A coworker' : 'Someone you met');
		const career = getCareer(rival.jobId);
		await lifeService.log(
			game,
			'rival',
			pick.kind === 'promotion'
				? `${name} at ${career ? getLocation(career.locationId).name : 'work'} has made it clear they're going for the next promotion too, and they don't like you. You have a rival.`
				: `${name} has been badmouthing you around town. You have a rival.`,
			'bad'
		);
		return;
	}
	if (rival.resolvedDay !== null) return;

	const name = await nameOf(rival.characterId, rival.kind === 'promotion' ? 'Your coworker' : 'Your rival');
	const set: Partial<Game> = {};

	// Beating them
	let how: string | null = null;
	if (rival.kind === 'promotion' && game.jobId === rival.jobId && game.jobRank > rival.rankAtStart) {
		how = 'got the promotion first';
	} else if (rival.kind === 'standing' || game.jobId !== rival.jobId) {
		if (tierOf(STANDING_TIERS, standingOf(game)).min >= (STANDING_TIERS.find((t) => t.id === RIVAL_BEATEN_STANDING)?.min ?? Infinity)) how = 'rose above it, respected around town';
		else if (tierOf(NOTORIETY_TIERS, notorietyOf(game)).min >= (NOTORIETY_TIERS.find((t) => t.id === RIVAL_BEATEN_NOTORIETY)?.min ?? Infinity)) how = 'became someone people are afraid to cross';
	}
	if (how) {
		await db.update(rivals).set({ resolvedDay: game.day, resolvedHow: how }).where(eq(rivals.gameId, game.id));
		await lifeService.log(game, 'rival', `You beat ${name}: you ${how}. They've gone quiet.`, 'good');
		return;
	}
	// Left the job they were competing with you over: it's personal now
	if (rival.kind === 'promotion' && game.jobId !== rival.jobId) {
		await db.update(rivals).set({ kind: 'standing', jobId: null }).where(eq(rivals.gameId, game.id));
		rival = { ...rival, kind: 'standing', jobId: null };
	}

	// One-upping you, a day at a time
	if (rival.jabDay < game.day) {
		let performance = game.jobPerformance;
		const career = getCareer(rival.jobId);
		const place = career ? getLocation(career.locationId).name : 'work';
		for (let d = rival.jabDay + 1; d <= game.day; d++) {
			if (chance() >= RIVAL_JAB_CHANCE) continue;
			const lines = RIVAL_JABS[rival.kind];
			let text = lines[randomInt(0, lines.length)].replace('{name}', name).replace('{place}', place);
			if (rival.kind === 'promotion') {
				performance = Math.max(0, performance - RIVAL_JAB_PERFORMANCE);
				text += ` Performance −${RIVAL_JAB_PERFORMANCE}.`;
			}
			await lifeService.log(game, 'rival', text, 'bad', stampOn(game, d, 17));
		}
		await db.update(rivals).set({ jabDay: game.day }).where(eq(rivals.gameId, game.id));
		if (performance !== game.jobPerformance) set.jobPerformance = performance;
	}
	return set;
});

/** Reputation tiers announced when they change (the first look just records them). */
registerCatchUp('reputation', async (game) => {
	const s = standingTier(game);
	const n = notorietyTier(game);
	const now = `${s.id}|${n.id}`;
	if (game.repTiers === now) return;
	if (game.repTiers !== '') {
		const [oldS, oldN] = game.repTiers.split('|');
		if (oldS !== s.id) {
			const up = STANDING_TIERS.findIndex((t) => t.id === s.id) > STANDING_TIERS.findIndex((t) => t.id === oldS);
			await lifeService.log(game, 'reputation', `Standing in town: ${s.label}.${up ? ' People nod to you now.' : ' People have started to talk.'}`, up ? 'good' : 'bad');
		}
		if (oldN !== n.id) {
			const up = NOTORIETY_TIERS.findIndex((t) => t.id === n.id) > NOTORIETY_TIERS.findIndex((t) => t.id === oldN);
			await lifeService.log(game, 'reputation', `In the wrong circles you're ${up ? 'now' : 'no longer'} ${up ? n.label.toLowerCase() : oldTierLabel(oldN)}.`, 'neutral');
		}
	}
	return { repTiers: now };
});

function oldTierLabel(id: string): string {
	return (NOTORIETY_TIERS.find((t) => t.id === id)?.label ?? id).toLowerCase();
}

