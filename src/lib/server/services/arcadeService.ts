import { db } from '../db';
import { arcadeScores, games } from '../db/schema';
import { and, eq, inArray, lt } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { memoryService } from './memoryService';
import { textService } from './textService';
import { lifeService, registerCatchUp } from './lifeService';
import { computerService } from './computerService';
import { spendTime } from '$lib/game/needs';
import { formatMoney } from '$lib/game/money';
import { weekOf, weekStartDay } from '$lib/game/finance';
import {
	ARCADE_WEEKLY_PRIZE,
	arcadeMinutes,
	getArcadeGame,
	parseArcadeScore,
	topsBoard,
	type ArcadeId
} from '$lib/game/arcade';

/** Your bests by game: this week, last week and ever. */
export interface ArcadeSummary {
	week: Partial<Record<ArcadeId, number>>;
	lastWeek: Partial<Record<ArcadeId, number>>;
	allTime: Partial<Record<ArcadeId, number>>;
}

/**
 * The home computer's arcade ($lib/game/arcade.ts): recording rounds, your
 * bests, and paying the weekly prize for each board you top.
 */
class ArcadeService {
	/**
	 * A round starts: stamp the real time, so `play` can tell how long it took.
	 * No game time passes yet. Starting again restarts the stamp.
	 */
	async start(gameId: number, userId: number): Promise<{ ok: true } | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		computerService.assertAtComputer(game);
		await db.update(games).set({ arcadeStartedAt: Date.now(), updatedAt: new Date() }).where(eq(games.id, gameId));
		return { ok: true };
	}

	/**
	 * A round played: the real minutes since `start` pass (arcadeMinutes) and the score is recorded
	 * against this week. As at the casino, crossing into a new hour counts as a
	 * stretch at home and rolls an encounter; within the hour it's left alone.
	 */
	async play(
		gameId: number,
		userId: number,
		arcadeId: string,
		rawScore: unknown
	): Promise<(ActionResult & { score: number; best: number; newBest: boolean; minutes: number }) | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const arcade = getArcadeGame(arcadeId);
		if (!arcade) throw new GameActionError('No such game', 400);
		const score = parseArcadeScore(rawScore);
		if (score === null) throw new GameActionError('score must be a whole number', 400);
		computerService.assertAtComputer(game);
		if (game.arcadeStartedAt === null) throw new GameActionError('Start a round first', 409);
		const minutes = arcadeMinutes(Date.now() - game.arcadeStartedAt);

		const week = weekOf(game.day);
		const before = (await this.summary(game)).week[arcade.id] ?? null;
		await db.insert(arcadeScores).values({
			gameId,
			arcadeId: arcade.id,
			week,
			score,
			day: game.day,
			hour: game.hour,
			minute: game.minute
		});

		const spent = spendTime(game, minutes);
		const newHour = spent.set.hour !== game.hour || spent.set.day !== game.day;
		const encounter =
			spent.passedOut !== null
				? NO_ENCOUNTER
				: newHour
					? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set)
					: {};
		const [updated] = await db
			.update(games)
			.set({ arcadeStartedAt: null, ...encounter, ...spent.set, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		memoryService.summariseEnded(gameId, userId);
		textService.missedMeetups(gameId, userId);
		if (newHour) gameService.maybeTextFirst(updated, userId, spent.passedOut);
		return {
			game: await lifeService.catchUp(updated, userId),
			passedOut: spent.passedOut,
			score,
			best: Math.max(score, before ?? 0),
			newBest: before === null || score > before,
			minutes
		};
	}

	/** Your bests by game this week, last week and ever. */
	async summary(game: Pick<Game, 'id' | 'day'>): Promise<ArcadeSummary> {
		const week = weekOf(game.day);
		const rows = await db
			.select({ arcadeId: arcadeScores.arcadeId, week: arcadeScores.week, score: arcadeScores.score })
			.from(arcadeScores)
			.where(eq(arcadeScores.gameId, game.id));
		const result: ArcadeSummary = { week: {}, lastWeek: {}, allTime: {} };
		const keep = (into: Partial<Record<ArcadeId, number>>, id: ArcadeId, score: number) => {
			into[id] = Math.max(into[id] ?? 0, score);
		};
		for (const row of rows) {
			const id = getArcadeGame(row.arcadeId)?.id;
			if (!id) continue;
			keep(result.allTime, id, row.score);
			if (row.week === week) keep(result.week, id, row.score);
			if (row.week === week - 1) keep(result.lastWeek, id, row.score);
		}
		return result;
	}

	/**
	 * Settle every finished week with rounds not yet settled: each board your
	 * best tops pays ARCADE_WEEKLY_PRIZE, logged at the start of the next week.
	 */
	async settle(game: Game): Promise<Partial<Game> | void> {
		const week = weekOf(game.day);
		const rows = await db
			.select()
			.from(arcadeScores)
			.where(and(eq(arcadeScores.gameId, game.id), eq(arcadeScores.settled, false), lt(arcadeScores.week, week)));
		if (rows.length === 0) return;

		const bests = new Map<string, { week: number; id: ArcadeId; best: number }>();
		for (const row of rows) {
			const id = getArcadeGame(row.arcadeId)?.id;
			if (!id) continue;
			const key = `${row.week}:${id}`;
			const entry = bests.get(key);
			if (!entry || row.score > entry.best) bests.set(key, { week: row.week, id, best: row.score });
		}

		let money = game.money;
		for (const { week: w, id, best } of [...bests.values()].sort((a, b) => a.week - b.week)) {
			if (!topsBoard(game.id, w, id, best)) continue;
			money = Math.round((money + ARCADE_WEEKLY_PRIZE) * 100) / 100;
			await lifeService.log(
				game,
				'computer',
				`Top of the ${getArcadeGame(id)!.title} board for the week with ${best.toLocaleString('en-US')}: ${formatMoney(ARCADE_WEEKLY_PRIZE)} prize.`,
				'good',
				{ day: weekStartDay(w + 1), hour: 0, minute: 0 }
			);
		}
		await db.update(arcadeScores).set({ settled: true }).where(inArray(arcadeScores.id, rows.map((r) => r.id)));
		return money !== game.money ? { money } : undefined;
	}
}

export const arcadeService = new ArcadeService();

registerCatchUp('arcade', (game) => arcadeService.settle(game));
