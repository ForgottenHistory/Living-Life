/**
 * Pump groups: private groups on Undertow that pump meme coins on Hopium
 * (`memecoins.ts`) and dump them again. Each rank on the forum
 * (`HACKER_RANKS`) lets you into the next one. A group says when a coin is
 * going up, and later that it's dumping. Shared by client and server; pure.
 *
 * - **A better group is earlier and more honest.** The first ones tell you
 *   late, and often you're the one being dumped on: the coin is a rug, and the
 *   warning comes after it's gone.
 * - **You have to be there.** Nothing pings you, so a pump you don't watch
 *   dumps without you. What following each group pays is checked by
 *   `scripts/sim_pumps.ts`.
 *
 * Pumps are computed from the life and the clock, never stored, like the
 * coins. A coin belongs to one group, so two never say different things.
 */
import { MINUTES_PER_HOUR } from './clock';
import { HACKER_RANKS } from './hacking';
import { boardCoins, type Coin } from './memecoins';
import { seeded } from './stocks';

export interface PumpGroup {
	id: string;
	name: string;
	about: string;
	/** The rank that lets you in. */
	rank: (typeof HACKER_RANKS)[number]['label'];
	/** Hidden: how many of its coins that will really pump it calls, and how many rugs. */
	real: number;
	fake: number;
	/** How long before the top you hear about it, in minutes: from, to. */
	lead: readonly [number, number];
	/** How long after the top it says it's dumping. */
	late: number;
}

export const PUMP_GROUPS: readonly PumpGroup[] = [
	{ id: 'moonboys', name: 'Moon Boys', about: 'Loud, late and often wrong.', rank: 'Script kiddie', real: 0.4, fake: 0.18, lead: [30, 80], late: 45 },
	{ id: 'pumproom', name: 'The Pump Room', about: 'They know what they are doing. Sometimes to you.', rank: 'Operator', real: 0.4, fake: 0.13, lead: [40, 105], late: 30 },
	{ id: 'nightdesk', name: 'Night Desk', about: 'Fewer people, better calls.', rank: 'Ghost', real: 0.4, fake: 0.1, lead: [45, 120], late: 20 },
	{ id: 'inner', name: 'The Inner Circle', about: 'The people who decide what goes up.', rank: 'Myth', real: 0.4, fake: 0.07, lead: [50, 130], late: 15 }
];

/** The rep a group wants. */
export const groupRep = (group: PumpGroup) => HACKER_RANKS.find((r) => r.label === group.rank)!.min;

export interface Pump {
	coin: Coin;
	/** Hopium minute they say it's going up, and that it's dumping. */
	at: number;
	dumpAt: number;
}

/** The youngest a coin is when they call it. */
const YOUNGEST = 5;
/** On a rug, the warning comes this long after the dev has gone. */
const RUG_LATE = 5;

/** The age a coin is at its highest, on its shape. */
const peakAge = (coin: Coin) => coin.keys.reduce((best, key) => (key[1] > best[1] ? key : best))[0];

/** What a group makes of a coin, or null if it leaves it alone. */
export function pumpOf(gameId: number, group: PumpGroup, coin: Coin): Pump | null {
	const r = (n: number) => seeded(gameId, 'pump', coin.id, n);
	if (PUMP_GROUPS[Math.floor(r(0) * PUMP_GROUPS.length)] !== group) return null;
	const calls = coin.fate === 'pump' ? group.real : coin.fate === 'rug' ? group.fake : 0;
	if (r(1) >= calls) return null;
	const top = peakAge(coin);
	const [from, to] = group.lead;
	const at = Math.round(coin.launch + Math.max(YOUNGEST, top - (from + (to - from) * r(2))));
	const dumpAt = Math.round(coin.launch + (coin.rugAge !== null ? coin.rugAge + RUG_LATE : top + group.late));
	return { coin, at, dumpAt };
}

/** A dump stays up this long; after that it's only in the group's record. */
export const DUMP_SHOWN = 3 * MINUTES_PER_HOUR;
/** How many finished pumps the record shows. */
export const RECORD_SIZE = 5;

/** Everything a group has called by `now` that's still on Hopium's board, newest first. */
export function pumpsBy(gameId: number, group: PumpGroup, now: number, cityName = ''): Pump[] {
	return boardCoins(gameId, now, cityName)
		.map((coin) => pumpOf(gameId, group, coin))
		.filter((pump): pump is Pump => pump !== null && pump.at <= now)
		.sort((a, b) => b.at - a.at);
}
