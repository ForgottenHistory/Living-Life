import { db } from '../db';
import { games } from '../db/schema';
import { eq, sql } from 'drizzle-orm';
import type { ReputationAxis } from '$lib/game/underworld';

/**
 * Reputation's stored part ($lib/game/underworld.ts: standing and notoriety
 * are these bumps plus what shows by itself, your home, rank, record and the
 * casino). Any system can bump an axis when something talked-about happens.
 * Only db and schema imported, so lifeService and the rest can call it
 * without import cycles. Tier changes are announced by the `reputation`
 * catch-up (underworldService), not here.
 */
class ReputationService {
	/**
	 * Add `amount` (negative to lower) to an axis on the life. Written as an
	 * increment on the row, so a caller's own update of other columns doesn't
	 * undo it. `reason` is for the log only.
	 */
	async bump(game: { id: number }, axis: ReputationAxis, amount: number, reason: string): Promise<void> {
		if (!amount) return;
		const column = axis === 'standing' ? games.standing : games.notoriety;
		await db
			.update(games)
			.set(axis === 'standing' ? { standing: sql`round(${column} + ${amount}, 1)` } : { notoriety: sql`round(${column} + ${amount}, 1)` })
			.where(eq(games.id, game.id));
		console.log(`⭐ Reputation: ${axis} ${amount > 0 ? '+' : ''}${amount} (${reason})`);
	}
}

export const reputationService = new ReputationService();
