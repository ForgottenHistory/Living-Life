import { db } from '../db';
import { games, messages, payments } from '../db/schema';
import type { Contact, Game, Message, Payment } from '../db/schema';
import { and, desc, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm';
import { GIFT_DAYS, POINTS_MONEY_SENT, giftMost, paymentNotice, type PaymentPlan, type ThreadMessage } from '$lib/game/payments';
import { POINTS_FAVOUR_DECLINED } from '$lib/game/people';
import { formatMoney } from '$lib/game/money';
import { GameActionError } from './gameActionError';
import { lifeService } from './lifeService';
import { peopleService } from './peopleService';

/**
 * Money sent or asked for in the middle of a text thread. The decision engine
 * chooses it (textService.decide); this moves it. Each payment has a notice in
 * the thread (role 'system'), so it isn't part of a reply: rerolling the reply
 * neither takes the money back nor sends it again.
 */
class PaymentService {
	/** The thread with each payment on its notice, for the page. */
	async withPayments(all: Message[]): Promise<ThreadMessage[]> {
		const notices = all.filter((m) => m.role === 'system').map((m) => m.id);
		if (notices.length === 0) return all;
		const rows = await db.select().from(payments).where(inArray(payments.messageId, notices));
		const byMessage = new Map(rows.map((p) => [p.messageId, p]));
		return all.map((m) => {
			const p = byMessage.get(m.id);
			return p ? { ...m, payment: { id: p.id, kind: p.kind, amount: p.amount, note: p.note, state: p.state } } : m;
		});
	}

	/** Their latest payment still in the thread, or null. */
	async latest(gameId: number, characterId: number): Promise<Payment | null> {
		const [row] = await db
			.select()
			.from(payments)
			.where(and(eq(payments.gameId, gameId), eq(payments.characterId, characterId), isNotNull(payments.messageId)))
			.orderBy(desc(payments.id))
			.limit(1);
		return row ?? null;
	}

	/** What they'd still part with for you: by how close you are, less what they've sent lately. */
	async canSpare(game: Game, contact: Contact): Promise<number> {
		const [row] = await db
			.select({ sent: sql<number>`coalesce(sum(${payments.amount}), 0)` })
			.from(payments)
			.where(
				and(
					eq(payments.gameId, game.id),
					eq(payments.characterId, contact.characterId),
					eq(payments.kind, 'gift'),
					gt(payments.day, game.day - GIFT_DAYS)
				)
			);
		return Math.max(0, cents(giftMost(contact.relationship) - (row?.sent ?? 0)));
	}

	/** Do what was decided: the notice in the thread, and a gift's money in your pocket. Returns the game. */
	async make(game: Game, conversationId: number, character: { id: number; name: string }, userName: string, plan: PaymentPlan): Promise<Game> {
		const [notice] = await db
			.insert(messages)
			.values({
				conversationId,
				role: 'system',
				content: paymentNotice(plan, character.name, userName),
				sentDay: game.day,
				sentHour: game.hour,
				sentMinute: game.minute
			})
			.returning({ id: messages.id });
		await db.insert(payments).values({
			gameId: game.id,
			characterId: character.id,
			messageId: notice.id,
			...plan,
			state: plan.kind === 'gift' ? 'paid' : 'open',
			day: game.day
		});
		if (plan.kind !== 'gift') return game;
		// On top of what you have now: the reply took a while to write
		const [updated] = await db
			.update(games)
			.set({ money: sql`round(${games.money} + ${plan.amount}, 2)`, updatedAt: new Date() })
			.where(eq(games.id, game.id))
			.returning();
		await lifeService.log(updated, 'people', `${character.name} sent you ${formatMoney(plan.amount)}${plan.note ? `: "${plan.note}"` : ''}.`, 'good');
		return updated;
	}

	/** Your answer to money they've asked for: send it, or don't. Takes no time. Returns the game. */
	async answer(
		game: Game,
		conversationId: number,
		character: { id: number; name: string },
		userName: string,
		paymentId: number,
		pay: boolean
	): Promise<Game> {
		const [request] = await db
			.select()
			.from(payments)
			.where(and(eq(payments.id, paymentId), eq(payments.gameId, game.id), eq(payments.characterId, character.id), eq(payments.kind, 'request')))
			.limit(1);
		if (!request) throw new GameActionError("They haven't asked you for money", 404);
		if (request.state !== 'open') throw new GameActionError("You've already answered that", 409);
		const amount = formatMoney(request.amount);
		if (pay && game.money < request.amount) throw new GameActionError(`You don't have ${amount}`, 409);
		// Only once, however often it's clicked
		const answered = await db
			.update(payments)
			.set({ state: pay ? 'paid' : 'declined' })
			.where(and(eq(payments.id, request.id), eq(payments.state, 'open')))
			.returning({ id: payments.id });
		if (answered.length === 0) throw new GameActionError("You've already answered that", 409);

		let updated = game;
		if (pay) {
			[updated] = await db
				.update(games)
				.set({ money: sql`round(${games.money} - ${request.amount}, 2)`, updatedAt: new Date() })
				.where(eq(games.id, game.id))
				.returning();
			await lifeService.log(updated, 'people', `You sent ${character.name} ${amount}${request.note ? `: "${request.note}"` : ''}.`, 'neutral');
		}
		await peopleService.addPoints(game.id, character.id, pay ? POINTS_MONEY_SENT : POINTS_FAVOUR_DECLINED);
		await db.insert(messages).values({
			conversationId,
			role: 'system',
			content: pay ? `[${userName} sent ${character.name} the ${amount}]` : `[${userName} didn't send ${character.name} the ${amount}]`,
			sentDay: game.day,
			sentHour: game.hour,
			sentMinute: game.minute
		});
		return updated;
	}
}

const cents = (n: number) => Math.round(n * 100) / 100;

export const paymentService = new PaymentService();
