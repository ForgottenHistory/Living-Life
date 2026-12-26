/**
 * Blackout's livelier locks: circuits, echoes, tripwires, spin locks and
 * data streams. Each has a maker, its rules, and what the client may see of it;
 * `hacking.ts` deals them out next to the grid, the password and the signal,
 * and says what a mistake costs. What's played in real time (a spin lock, a
 * stream) is judged from what the browser reports, like the mini games.
 */
import type { Rig, Tier } from './hacking';

type Rng = () => number;
const between = (min: number, max: number, rng: Rng) => min + Math.floor(rng() * (max - min + 1));
const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];

// ── Circuit: turn the pieces until the power gets across ──

/** Sides of a piece, as bits, clockwise from the top. */
export const SIDES = [1, 2, 4, 8] as const;
const STEP: readonly (readonly [col: number, row: number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export interface CircuitLock {
	kind: 'circuit';
	cols: number;
	rows: number;
	/** Which sides each piece joins, row by row, before it's turned. */
	tiles: number[];
	/** The rows the power comes in at on the left, and has to leave from on the right. */
	from: number;
	to: number;
	/** How long before the power comes on; null when it waits for you. */
	ms: number | null;
}
const CIRCUIT_SIZE: Record<Tier, readonly [cols: number, rows: number]> = { 1: [5, 4], 2: [6, 5], 3: [7, 5] };
const CIRCUIT_MS: Record<Tier, number> = { 1: 45_000, 2: 60_000, 3: 70_000 };
/** The injector holds the power back this much longer. */
const INJECTOR_TIME = 1.5;
const STRAIGHT = 5;
const BEND = 3;
const TEE = 7;

/** A piece turned a quarter clockwise, `times` times. */
export function turned(tile: number, times: number): number {
	let t = tile;
	for (let i = 0; i < times % 4; i++) t = ((t << 1) & 15) | (t >> 3);
	return t;
}

export function makeCircuit(tier: Tier, rig: Rig, rng: Rng): CircuitLock {
	const [cols, rows] = CIRCUIT_SIZE[tier];
	const tiles = Array.from({ length: cols * rows }, () => pick([STRAIGHT, BEND, BEND, TEE], rng));
	// Lay a way across first: into each column, up or down in it, and on
	const from = between(0, rows - 1, rng);
	let row = from;
	for (let col = 0; col < cols; col++) {
		const out = between(0, rows - 1, rng);
		if (out === row) tiles[row * cols + col] = STRAIGHT;
		else {
			const way = Math.sign(out - row);
			for (let r = row; r !== out + way; r += way) tiles[r * cols + col] = r === row || r === out ? BEND : STRAIGHT;
		}
		row = out;
	}
	return {
		kind: 'circuit',
		cols,
		rows,
		tiles: tiles.map((t) => turned(t, between(0, 3, rng))),
		from,
		to: row,
		ms: rig.tools.includes('surge') ? null : CIRCUIT_MS[tier] * (rig.tools.includes('injector') ? INJECTOR_TIME : 1)
	};
}

/** The pieces the power reaches, with each turned `turns` times. */
export function powered(lock: CircuitLock, turns: readonly number[]): Set<number> {
	const { cols, rows } = lock;
	const at = (i: number) => turned(lock.tiles[i], turns[i] ?? 0);
	const start = lock.from * cols;
	const live = new Set<number>();
	const queue = at(start) & SIDES[3] ? [start] : [];
	while (queue.length > 0) {
		const i = queue.pop()!;
		if (live.has(i)) continue;
		live.add(i);
		STEP.forEach(([dc, dr], side) => {
			const [c, r] = [(i % cols) + dc, Math.floor(i / cols) + dr];
			if (c < 0 || r < 0 || c >= cols || r >= rows) return;
			const next = r * cols + c;
			if (at(i) & SIDES[side] && at(next) & SIDES[(side + 2) % 4]) queue.push(next);
		});
	}
	return live;
}

export function circuitSolved(lock: CircuitLock, turns: readonly number[]): boolean {
	const last = lock.to * lock.cols + lock.cols - 1;
	return powered(lock, turns).has(last) && (turned(lock.tiles[last], turns[last] ?? 0) & SIDES[1]) !== 0;
}

// ── Echo: watch the pads light up, then play it back ──

export interface EchoLock {
	kind: 'echo';
	/** Pads along a side. */
	size: number;
	rounds: number[][];
	round: number;
}
/** What the client gets: this round's pads only. */
export interface EchoView {
	kind: 'echo';
	size: number;
	show: number[];
	round: number;
	of: number;
}
const ECHO_SIZE: Record<Tier, number> = { 1: 3, 2: 3, 3: 4 };
const ECHO_ROUNDS: Record<Tier, readonly number[]> = { 1: [3, 4, 5], 2: [4, 5, 6], 3: [4, 5, 6] };

/** Pads to light, never the same one twice running. */
export function echoOf(length: number, size: number, rng: Rng): number[] {
	const pads: number[] = [];
	while (pads.length < length) {
		const pad = between(0, size * size - 1, rng);
		if (pad !== pads[pads.length - 1]) pads.push(pad);
	}
	return pads;
}
export function makeEcho(tier: Tier, rig: Rig, rng: Rng): EchoLock {
	const size = ECHO_SIZE[tier];
	// A keylogger has heard some of it before
	const less = rig.tools.includes('keylogger') ? 1 : 0;
	const rounds = ECHO_ROUNDS[tier].slice(0, rig.tools.includes('pitch') ? -1 : undefined);
	return { kind: 'echo', size, rounds: rounds.map((n) => echoOf(n - less, size, rng)), round: 0 };
}
export const echoView = (lock: EchoLock): EchoView => ({ kind: 'echo', size: lock.size, show: lock.rounds[lock.round], round: lock.round, of: lock.rounds.length });

// ── Tripwires: cross the field; each square counts the wires next to it ──

export interface TripwireLock {
	kind: 'tripwire';
	cols: number;
	rows: number;
	wires: boolean[];
	/** Squares you can see: stepped on, tripped, or marked for you. */
	seen: boolean[];
}
/** What the client gets: a count, a wire you know of, or null for a square you haven't seen. */
export interface TripwireView {
	kind: 'tripwire';
	cols: number;
	rows: number;
	squares: (number | 'wire' | null)[];
}
const FIELD: Record<Tier, readonly [cols: number, rows: number]> = { 1: [7, 5], 2: [8, 6], 3: [9, 6] };
const WIRE_SHARE: Record<Tier, number> = { 1: 0.2, 2: 0.23, 3: 0.26 };
/** The share of the wires Process of Elimination marks. */
const CRIB_WIRES = 0.5;

type Field = Pick<TripwireLock, 'cols' | 'rows'>;
/** The squares around one, corners included. */
export function around({ cols, rows }: Field, i: number): number[] {
	const [c, r] = [i % cols, Math.floor(i / cols)];
	const out: number[] = [];
	for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++)
		for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) if (x !== c || y !== r) out.push(y * cols + x);
	return out;
}
const lastColumn = (f: Field, i: number) => i % f.cols === f.cols - 1;

/** Squares you get to from the left without touching a wire. */
function crossable(lock: TripwireLock): boolean {
	const queue = Array.from({ length: lock.rows }, (_, r) => r * lock.cols);
	const been = new Set(queue);
	while (queue.length > 0) {
		const i = queue.pop()!;
		if (lastColumn(lock, i)) return true;
		for (const n of around(lock, i)) if (!lock.wires[n] && !been.has(n)) queue.push((been.add(n), n));
	}
	return false;
}

/** See a square, and with nothing next to it, everything around it too. */
export function stepOn(lock: TripwireLock, square: number): void {
	const queue = [square];
	while (queue.length > 0) {
		const i = queue.pop()!;
		if (lock.seen[i] && i !== square) continue;
		lock.seen[i] = true;
		if (!lock.wires[i] && around(lock, i).every((n) => !lock.wires[n])) queue.push(...around(lock, i).filter((n) => !lock.seen[n]));
	}
}
/** You've got a foot on the far side. */
export const crossed = (lock: TripwireLock) => lock.seen.some((seen, i) => seen && !lock.wires[i] && lastColumn(lock, i));

export function makeTripwire(tier: Tier, rig: Rig, rng: Rng): TripwireLock {
	const [cols, rows] = FIELD[tier];
	while (true) {
		const wires = Array.from({ length: cols * rows }, (_, i) => i % cols > 0 && rng() < WIRE_SHARE[tier]);
		const lock: TripwireLock = { kind: 'tripwire', cols, rows, wires, seen: wires.map(() => false) };
		if (!crossable(lock)) continue;
		for (let r = 0; r < rows; r++) stepOn(lock, r * cols);
		// One that solves itself is no lock
		if (crossed(lock)) continue;
		if (rig.tools.includes('crib')) wires.forEach((wire, i) => { if (wire && rng() < CRIB_WIRES) lock.seen[i] = true; });
		return lock;
	}
}

export const tripwireView = (lock: TripwireLock): TripwireView => ({
	kind: 'tripwire',
	cols: lock.cols,
	rows: lock.rows,
	squares: lock.wires.map((wire, i) => (!lock.seen[i] ? null : wire ? 'wire' : around(lock, i).filter((n) => lock.wires[n]).length))
});
/** Whether you can step on a square: unseen, and next to one you've been on. */
export const canStep = (view: TripwireView, i: number) => view.squares[i] === null && around(view, i).some((n) => typeof view.squares[n] === 'number');

// ── Spin lock: stop the needle in the gap, ring by ring ──

export interface SpinRing {
	/** Where the gap is and how wide, in degrees clockwise from the top. */
	gap: number;
	width: number;
	/** Degrees a second; below zero goes the other way. */
	speed: number;
}
export interface SpinLock {
	kind: 'spin';
	rings: SpinRing[];
	/** How many are open. */
	done: number;
}
const SPIN_RINGS: Record<Tier, number> = { 1: 3, 2: 4, 3: 5 };
const SPIN_WIDTH: Record<Tier, number> = { 1: 52, 2: 44, 3: 38 };
const SPIN_SPEED: Record<Tier, number> = { 1: 130, 2: 160, 3: 185 };
/** Each ring is this much faster than the last. */
const SPIN_FASTER = 1.12;
const HARMONIZER_WIDTH = 16;
/** Molasses slows the needles to this. */
const MOLASSES_SPEED = 0.6;

export function makeSpin(tier: Tier, rig: Rig, rng: Rng): SpinLock {
	const way = rng() < 0.5 ? 1 : -1;
	return {
		kind: 'spin',
		done: 0,
		rings: Array.from({ length: SPIN_RINGS[tier] }, (_, i) => ({
			gap: between(0, 359, rng),
			width: SPIN_WIDTH[tier] + (rig.tools.includes('harmonizer') ? HARMONIZER_WIDTH : 0),
			speed: Math.round(SPIN_SPEED[tier] * SPIN_FASTER ** i * (rig.tools.includes('molasses') ? MOLASSES_SPEED : 1)) * (i % 2 ? -way : way)
		}))
	};
}
/** Whether a needle at `angle` is in the ring's gap. */
export function inGap(ring: SpinRing, angle: number): boolean {
	const off = Math.abs((((angle - ring.gap) % 360) + 540) % 360 - 180);
	return off <= ring.width / 2;
}

// ── Stream: find four codes in a row in a sliding wall of them ──

export interface StreamLock {
	kind: 'stream';
	cols: number;
	/** The wall, row by row; the end carries on at the start. */
	codes: string[];
	/** The ones to find, standing in a row once. */
	need: string[];
	/** How long you have, and how often it all slides on a square. */
	ms: number;
	slideMs: number;
	/** Rounds done, and how many there are. */
	done: number;
	of: number;
}
export const STREAM_NEED = 4;
const STREAM_ROUNDS = 3;
const STREAM_SIZE: Record<Tier, readonly [cols: number, rows: number]> = { 1: [10, 6], 2: [12, 7], 3: [12, 8] };
const STREAM_MS: Record<Tier, number> = { 1: 24_000, 2: 22_000, 3: 20_000 };
const STREAM_SLIDE: Record<Tier, number> = { 1: 1200, 2: 1000, 3: 850 };
/** Each round has this much of the last one's time, and slides that much sooner. */
const STREAM_FASTER = 0.9;
/** Rows that begin like the right one and go wrong. */
const STREAM_LOOKALIKES: Record<Tier, number> = { 1: 4, 2: 6, 3: 8 };
const HARMONIZER_STREAM = 1.3;
const TAILWIND_SLIDE = 2;

/** Where the wanted codes stand, however often. */
const standing = (codes: readonly string[], need: readonly string[]) =>
	codes.flatMap((_, at) => (need.every((code, i) => codes[(at + i) % codes.length] === code) ? [at] : []));

export function makeStream(tier: Tier, rig: Rig, rng: Rng, done = 0): StreamLock {
	const [cols, rows] = STREAM_SIZE[tier];
	const size = cols * rows;
	const code = () => between(16, 255, rng).toString(16).toUpperCase();
	const pace = STREAM_FASTER ** done;
	while (true) {
		const codes = Array.from({ length: size }, code);
		const need = Array.from({ length: STREAM_NEED }, code);
		const put = (at: number, what: readonly string[]) => what.forEach((c, i) => { codes[(at + i) % size] = c; });
		for (let i = 0; i < STREAM_LOOKALIKES[tier]; i++) put(between(0, size - 1, rng), need.slice(0, between(2, STREAM_NEED - 1, rng)));
		put(between(0, size - 1, rng), need);
		if (standing(codes, need).length !== 1) continue;
		return {
			kind: 'stream',
			cols,
			codes,
			need,
			ms: Math.round(STREAM_MS[tier] * pace * (rig.tools.includes('harmonizer') ? HARMONIZER_STREAM : 1)),
			slideMs: Math.round(STREAM_SLIDE[tier] * pace * (rig.tools.includes('tailwind') ? TAILWIND_SLIDE : 1)),
			done,
			of: STREAM_ROUNDS
		};
	}
}
export const caught = (lock: StreamLock, at: number) => standing(lock.codes, lock.need).includes(at);
