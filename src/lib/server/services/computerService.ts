import { db } from '../db';
import { computerNotes, games } from '../db/schema';
import { and, desc, eq } from 'drizzle-orm';
import type { ComputerNote, Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService } from './lifeService';
import { MINUTES_PER_HOUR } from '$lib/game/clock';
import { STARVING_AT, spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { getLocation, isOpenAt } from '$lib/game/city';
import { getHome } from '$lib/game/homes';
import { skillLevels } from '$lib/game/skills';
import {
	BUY_COMPUTER_HOURS,
	ELECTRONICS_STORE_ID,
	GIG_LUCK,
	SETUP_MINUTES,
	WALLPAPER_PLACES,
	computerReady,
	computerTradeIn,
	expectedGigPay,
	getComputer,
	getGig,
	gigProblem
} from '$lib/game/computer';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The longest a note may be, so a paste can't fill the database. */
export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 20000;

/**
 * The home computer ($lib/game/computer.ts): buying one at the electronics
 * store, setting it up at home, and what the desktop at /computer does that
 * the phone can't (gigs, notes, the wallpaper).
 */
class ComputerService {
	/** At home with the computer set up there, or a 409 saying what's missing. */
	private assertAtComputer(game: Game): void {
		if (!getComputer(game.computerId)) throw new GameActionError("You don't have a computer", 409);
		if (game.homeId === null || game.locationId !== game.homeId) throw new GameActionError('Your computer is at home', 409);
		if (!computerReady(game)) throw new GameActionError('Set your computer up first', 409);
	}

	/**
	 * Buy a computer at the store (open, you're there). The one you have is
	 * traded in against it, and the new one comes boxed: set it up at home.
	 * Takes BUY_COMPUTER_HOURS.
	 */
	async buy(gameId: number, userId: number, computerId: string): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const computer = getComputer(computerId);
		if (!computer) throw new GameActionError('No such computer', 400);
		const store = getLocation(ELECTRONICS_STORE_ID);
		if (game.locationId !== ELECTRONICS_STORE_ID) throw new GameActionError(`Computers are sold at ${store.name}`, 400);
		if (!isOpenAt(store, game.hour)) throw new GameActionError(`${store.name} is closed`, 409);
		if (game.computerId === computer.id) throw new GameActionError('You already have one', 400);
		const old = getComputer(game.computerId);
		const cost = round2(Math.max(0, computer.price - computerTradeIn(old)));
		if (game.money < cost) throw new GameActionError(`You need ${formatMoney(cost)}`, 409);

		const spent = spendTime(game, BUY_COMPUTER_HOURS * MINUTES_PER_HOUR);
		const [updated] = await db
			.update(games)
			.set({
				computerId: computer.id,
				computerHomeId: null,
				money: round2(game.money - cost),
				...NO_ENCOUNTER,
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(
			updated,
			'computer',
			old
				? `Traded in your ${old.name.toLowerCase()} for a ${computer.name.toLowerCase()}. ${formatMoney(cost)} paid.`
				: `Bought a ${computer.name.toLowerCase()} for ${formatMoney(cost)}. It needs setting up at home.`,
			'good'
		);
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/**
	 * Unbox it and set it up in the home you're standing in: SETUP_MINUTES,
	 * clock-moving like waiting at home (the roommate may turn up). Passing
	 * out halfway leaves it boxed.
	 */
	async setUp(gameId: number, userId: number): Promise<ActionResult | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const computer = getComputer(game.computerId);
		if (!computer) throw new GameActionError("You don't have a computer", 409);
		if (game.homeId === null || game.locationId !== game.homeId) throw new GameActionError('You set it up at home', 400);
		if (computerReady(game)) throw new GameActionError("It's already set up", 400);

		const spent = spendTime(game, SETUP_MINUTES);
		const done = spent.passedOut === null;
		const [updated] = await db
			.update(games)
			.set({
				...(done ? { computerHomeId: game.homeId } : {}),
				...(done ? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set) : NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		if (done) {
			await lifeService.log(updated, 'computer', `Set up your ${computer.name.toLowerCase()} at ${getHome(game.homeId)?.name ?? 'home'}.`, 'neutral');
		}
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut };
	}

	/**
	 * A freelance gig on the computer: its minutes like a shift (paid at the
	 * end even if it exhausts you), pay by your level in its skill and the
	 * computer's power, a little luck, and experience in the skill.
	 */
	async gig(gameId: number, userId: number, gigId: string): Promise<(ActionResult & { earned: number; levelUp: number | null }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const gig = getGig(gigId);
		if (!gig) throw new GameActionError('No such gig', 400);
		this.assertAtComputer(game);
		const computer = getComputer(game.computerId)!;
		const levels = skillLevels(game.skills);
		const problem = gigProblem(gig, levels, computer);
		if (problem) throw new GameActionError(problem, 409);
		if (game.hunger >= STARVING_AT) throw new GameActionError("You're too hungry to work. Eat something first.", 409);

		const luck = GIG_LUCK.min + Math.random() * (GIG_LUCK.max - GIG_LUCK.min);
		const earned = round2(expectedGigPay(gig, levels[gig.skill], computer) * luck);
		const spent = spendTime(game, gig.minutes);
		const gained = await lifeService.gainSkill(game, gig.skill, gig.xp);
		const [updated] = await db
			.update(games)
			.set({
				money: round2(game.money + earned),
				skills: gained.skills,
				...(spent.passedOut === null
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: NO_ENCOUNTER),
				...spent.set,
				updatedAt: new Date()
			})
			.where(eq(games.id, gameId))
			.returning();
		await lifeService.log(updated, 'computer', `Finished a gig online (${gig.title.toLowerCase()}): ${formatMoney(earned)}.`, 'good');
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return { game: await lifeService.catchUp(updated, userId), passedOut: spent.passedOut, earned, levelUp: gained.levelUp };
	}

	/** Pick the desktop's wallpaper: a place's art, or null for plain. No time. */
	async setWallpaper(gameId: number, userId: number, wallpaper: string | null): Promise<{ game: Game } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		if (wallpaper !== null && !(WALLPAPER_PLACES as readonly string[]).includes(wallpaper)) {
			throw new GameActionError('No such wallpaper', 400);
		}
		const [updated] = await db
			.update(games)
			.set({ computerWallpaper: wallpaper, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		return { game: updated };
	}

	/** Every note in this life, last saved first. */
	async notes(gameId: number): Promise<ComputerNote[]> {
		return db
			.select()
			.from(computerNotes)
			.where(eq(computerNotes.gameId, gameId))
			.orderBy(desc(computerNotes.day), desc(computerNotes.hour), desc(computerNotes.minute), desc(computerNotes.id));
	}

	/** Write a note (a new one without `noteId`), stamped with the game time. No time passes. */
	async saveNote(
		gameId: number,
		userId: number,
		noteId: number | null,
		title: string,
		body: string
	): Promise<{ note: ComputerNote } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		this.assertAtComputer(game);
		const values = {
			title: title.slice(0, NOTE_TITLE_MAX),
			body: body.slice(0, NOTE_BODY_MAX),
			day: game.day,
			hour: game.hour,
			minute: game.minute
		};
		if (noteId === null) {
			const [note] = await db.insert(computerNotes).values({ gameId, ...values }).returning();
			return { note };
		}
		const [note] = await db
			.update(computerNotes)
			.set(values)
			.where(and(eq(computerNotes.id, noteId), eq(computerNotes.gameId, gameId)))
			.returning();
		if (!note) throw new GameActionError('No such note', 404);
		return { note };
	}

	async deleteNote(gameId: number, userId: number, noteId: number): Promise<{ ok: true } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		this.assertAtComputer(game);
		await db.delete(computerNotes).where(and(eq(computerNotes.id, noteId), eq(computerNotes.gameId, gameId)));
		return { ok: true };
	}
}

export const computerService = new ComputerService();
