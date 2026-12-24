import type { Game } from '../db/schema';
import { hopiumMinute, mcapAt } from '$lib/game/memecoins';
import { DUMP_SHOWN, PUMP_GROUPS, RECORD_SIZE, groupRep, pumpsBy, type Pump } from '$lib/game/pumpGroups';

/** The pump groups on Undertow (`$lib/game/pumpGroups.ts`) as you see them: what the ones you're in are saying. */
class PumpGroupService {
	/** What a group is worth, how a pump will go and one that's still to come never leave the server. */
	view(game: Game, rep: number) {
		const now = hopiumMinute(game.day, game.hour, game.minute);
		const change = ({ coin, at }: Pump, t: number) => (mcapAt(game.id, coin, t) ?? 0) / (mcapAt(game.id, coin, at) ?? coin.startMcap) - 1;
		return PUMP_GROUPS.map((group) => {
			const { id, name, about, rank } = group;
			const open = rep >= groupRep(group);
			const pumps = open ? pumpsBy(game.id, group, now, game.cityName) : [];
			return {
				id,
				name,
				about,
				rank,
				rep: groupRep(group),
				open,
				signals: pumps
					.filter((p) => now < p.dumpAt + DUMP_SHOWN)
					.map((p) => {
						const dumping = now >= p.dumpAt;
						return {
							coinId: p.coin.id,
							name: p.coin.name,
							ticker: p.coin.ticker,
							emoji: p.coin.emoji,
							dumping,
							/** Minutes since they said so. */
							age: now - (dumping ? p.dumpAt : p.at),
							/** Since they said it was going up. */
							change: change(p, now)
						};
					}),
				/** How the last ones went, from "going up" to "dumping". */
				record: pumps
					.filter((p) => now >= p.dumpAt)
					.slice(0, RECORD_SIZE)
					.map((p) => ({ coinId: p.coin.id, ticker: p.coin.ticker, change: change(p, p.dumpAt) }))
			};
		});
	}
}

export const pumpGroupService = new PumpGroupService();
