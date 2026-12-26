/**
 * Hitting back: somebody on the other side gets into *your* computer in the
 * middle of a hack, and you have a few seconds to throw them out. One comes as
 * you open a machine (never while you're at a lock), and nothing else works
 * until it's over. Played and judged in the browser, like the mini games; the
 * server keeps the time.
 */
import type { Tier } from './hacking';

export type AttackKind = 'swarm' | 'flood' | 'wires' | 'inject';

export const ATTACKS: Record<AttackKind, { name: string; how: string; ms: Record<Tier, number> }> = {
	swarm: { name: 'Swarm', how: 'Click every bug before they fill your screen', ms: { 1: 16_000, 2: 16_000, 3: 16_000 } },
	flood: { name: 'Flood', how: 'Catch the packets with your shield', ms: { 1: 16_000, 2: 16_000, 3: 16_000 } },
	wires: { name: 'Wiretap', how: 'Follow the lit wire and cut it at the other end', ms: { 1: 18_000, 2: 18_000, 3: 18_000 } },
	inject: { name: 'Injection', how: 'Type the lines to patch the hole', ms: { 1: 24_000, 2: 24_000, 3: 26_000 } }
};
export const ATTACK_KINDS = Object.keys(ATTACKS) as AttackKind[];

/** One under way. */
export interface Attack {
	kind: AttackKind;
	/** Ms since you connected. */
	at: number;
	ms: number;
}
/** One still to come: it hits when this many machines are open. */
export interface AttackPlan {
	kind: AttackKind;
	open: number;
}
/** The answer may be this late, for the line. */
export const ATTACK_GRACE_MS = 1500;
export const attackOver = (attack: Attack, elapsed: number) => elapsed >= attack.at + attack.ms + ATTACK_GRACE_MS;

/** How many hit back at most, and the chance of each. */
const ATTACKS_PER: Record<Tier, readonly number[]> = { 1: [0.65], 2: [1, 0.35], 3: [1, 1] };
/** How often the Doorman turns one away before it starts. */
export const DOORMAN_STOPS = 0.5;
/** The first machine is always quiet. */
const FIRST_OPEN = 2;

export function planAttacks(tier: Tier, machines: number, practice: boolean, shuffle: <T>(items: readonly T[]) => T[], rng: () => number): AttackPlan[] {
	const kinds = shuffle(ATTACK_KINDS);
	const slots = Array.from({ length: Math.max(0, machines - FIRST_OPEN + 1) }, (_, i) => FIRST_OPEN + i);
	// Practice shows them all, with a quiet machine in between
	if (practice) return kinds.map((kind, i) => ({ kind, open: FIRST_OPEN + i * 2 })).filter((a) => a.open <= machines);
	const when = shuffle(slots);
	return ATTACKS_PER[tier].filter((chance) => rng() < chance).flatMap((_, i) => (when[i] ? [{ kind: kinds[i], open: when[i] }] : []));
}

// ── The size of each ──

/** Bugs there from the start, squares to fill, and how often one more hatches. */
export const SWARM: Record<Tier, { bugs: number; cols: number; rows: number; hatchMs: number }> = {
	1: { bugs: 7, cols: 6, rows: 4, hatchMs: 850 },
	2: { bugs: 9, cols: 7, rows: 4, hatchMs: 720 },
	3: { bugs: 10, cols: 7, rows: 5, hatchMs: 620 }
};
/** Packets that come down, how many may get past you, and seconds each takes. */
export const FLOOD: Record<Tier, { packets: number; misses: number; fall: number }> = {
	1: { packets: 12, misses: 3, fall: 2.3 },
	2: { packets: 15, misses: 3, fall: 2 },
	3: { packets: 18, misses: 3, fall: 1.8 }
};
/** Wires in the tangle, and how many to cut. */
export const WIRES: Record<Tier, { wires: number; cuts: number }> = { 1: { wires: 5, cuts: 3 }, 2: { wires: 6, cuts: 3 }, 3: { wires: 7, cuts: 3 } };

/** Lines to type at an injection. Make-believe, like everything here. */
export const INJECT_LINES: Record<Tier, readonly string[]> = {
	1: ['close port 80', 'drop guest', 'lock the door', 'flush memory', 'kick intruder', 'deny all', 'burn the bridge', 'hide my files', 'change the key', 'unplug camera'],
	2: ['close port 8080', 'drop user ghost', 'flush cache --all', 'deny from 10.0.0.9', 'lock vault --now', 'kill shell 4471', 'patch kernel.sys', 'revoke key 0x7f', 'mute mic --hard'],
	3: ['iptables --drop 10.4.2.9', 'revoke token 0xbeef --all', 'chmod 000 /home/me/*', 'patch /sys/kernel.c --now', 'kill -9 ghost.exe', 'mount /dev/null /ears', 'route del --force eth0', 'shred /tmp/not_a_virus']
};
export const INJECT_COUNT = 3;
