/**
 * Hacking from the home computer, through the Blackout app: breaking into
 * people's devices and the marks in `hackMarks.ts`, one machine at a time,
 * while they trace you. Rules and pure helpers shared by client and server;
 * `hackService` runs it. Everything here is make-believe: the locks are
 * puzzles, not how any real system works.
 *
 * - **A hack is a small network.** You start at its edge; opening a machine
 *   shows what it holds and what it leads to.
 * - **Each machine has a lock**, one of three puzzles (`LockKind`): `breach`
 *   (pick codes from a grid, alternating row and column), `password` (guess
 *   from a list, told how many letters fit) and `signal` (match a wave).
 * - **The trace runs in real time** (`traceAt`). Mistakes add to it, and so
 *   does a watchdog you don't kill in time. At 100 you're traced: everything
 *   you took is lost. Leave with `disconnect` before that and it's yours.
 * - **The computer matters**: its power decides which targets it can take on
 *   (`tier`), how long a trace takes, how fast files copy and decrypt, how many codes fit
 *   in the breach buffer and how many leeches it can run.
 */
import { COMPUTERS } from './computer';
import { weekOf } from './finance';
import { seeded } from './news';

export const HACK_APP_NAME = 'Blackout';

export type Tier = 1 | 2 | 3;

// ── Your rig ──

/** What the computer's power (1-3) gives you. */
export const RIG: Record<number, { time: number; speed: number; buffer: number; slots: number }> = {
	1: { time: 1, speed: 1, buffer: 5, slots: 1 },
	2: { time: 1.25, speed: 1.6, buffer: 6, slots: 3 },
	3: { time: 1.5, speed: 2.4, buffer: 7, slots: 6 }
};
export const rigOf = (power: number) => RIG[power] ?? RIG[1];

/** The Hacking level it takes to go after each tier. */
export const TIER_LEVEL: Record<Tier, number> = { 1: 0, 2: 2, 3: 5 };
export const TIER_LABEL: Record<Tier, string> = { 1: 'Soft', 2: 'Hardened', 3: 'Fortress' };

/** Why this rig and level can't take on a tier, or null if they can. */
export function tierProblem(tier: Tier, power: number, level: number): string | null {
	if (power < tier) return `Needs a ${COMPUTERS.find((c) => c.power >= tier)?.name.toLowerCase() ?? 'better computer'}`;
	if (level < TIER_LEVEL[tier]) return `Needs Hacking level ${TIER_LEVEL[tier]}`;
	return null;
}

/** Software from Undertow that changes a hack once you own it (undertow.ts sells it). */
export type ToolId = 'vpn' | 'mesh' | 'skeleton' | 'injector' | 'harmonizer' | 'mole';
/** One-use software. */
export type SupplyId = 'smoke' | 'zeroday' | 'leech';

export interface Rig {
	power: number;
	level: number;
	tools: readonly ToolId[];
	heat: number;
}

// ── The trace ──

/** Milliseconds until you're traced, before anything helps. */
export const TRACE_MS = 220_000;
/** Each Hacking level adds this share. */
export const TRACE_PER_LEVEL = 0.03;
/** The VPN and the mesh add this share (the best one you own counts). */
export const TRACE_TOOL: Partial<Record<ToolId, number>> = { vpn: 0.2, mesh: 0.45 };
/** At full police heat they find you this much sooner. */
export const TRACE_HEAT_CUT = 0.35;
/** Practice gives you all the time you need. */
export const PRACTICE_TRACE_MS = 900_000;

/** What mistakes and helpers do to the trace, in points of 100. */
export const NOISE = {
	breachFailed: 12,
	wrongPassword: 3,
	lockedOut: 12,
	mistuned: 6,
	watchdog: 14,
	smoke: -30,
	/** Taking over a camera system blinds whoever is looking. */
	cameras: -15
} as const;

export function traceMs(rig: Rig): number {
	const tool = Math.max(0, ...rig.tools.map((t) => TRACE_TOOL[t] ?? 0));
	return Math.round(TRACE_MS * rigOf(rig.power).time * (1 + TRACE_PER_LEVEL * rig.level) * (1 + tool) * (1 - (TRACE_HEAT_CUT * rig.heat) / 100));
}

/** A process that sniffs you out unless you type `kill <pid>` in time. */
export interface Watchdog {
	pid: number;
	/** When it wakes, in ms since you connected. */
	at: number;
	killed: boolean;
}
/** How long you have to kill one. */
export const WATCHDOG_MS = 10_000;

/** How far along the trace is, 0-100, `elapsed` ms after connecting. */
export function traceAt(s: { limitMs: number; noise: number; dogs: readonly Watchdog[] }, elapsed: number): number {
	const bitten = s.dogs.filter((d) => !d.killed && elapsed >= d.at + WATCHDOG_MS).length;
	return Math.max(0, Math.min(100, (elapsed / s.limitMs) * 100 + s.noise + bitten * NOISE.watchdog));
}

// ── Locks ──

export type LockKind = 'breach' | 'password' | 'signal';
export const LOCK_LABEL: Record<LockKind, string> = { breach: 'Memory grid', password: 'Password', signal: 'Encrypted signal' };

export interface BreachLock {
	kind: 'breach';
	grid: string[][];
	need: string[];
	buffer: number;
}
export interface PasswordLock {
	kind: 'password';
	words: string[];
	answer: string;
	guesses: { word: string; hits: number }[];
	left: number;
}
/** Each 0-100, as the sliders are. Phase goes round. */
export interface Wave {
	freq: number;
	amp: number;
	phase: number;
}
export interface SignalLock {
	kind: 'signal';
	wave: Wave;
	tolerance: number;
}
export type Lock = BreachLock | PasswordLock | SignalLock;

const CODES = ['1C', '55', '7A', 'BD', 'E9', 'FF'];

/** How many codes in a row a tier's grid wants. */
const BREACH_NEED: Record<Tier, number> = { 1: 3, 2: 4, 3: 5 };
const BREACH_SIZE: Record<Tier, number> = { 1: 5, 2: 5, 3: 6 };

type Rng = () => number;
const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)];
const between = (min: number, max: number, rng: Rng) => min + Math.floor(rng() * (max - min + 1));
function shuffled<T>(items: readonly T[], rng: Rng): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}

export type Cell = readonly [row: number, col: number];

/** Whether `cell` may be picked after `path`: the top row first, then the last one's column, then its row, and so on. */
export function canPick(path: readonly Cell[], [row, col]: Cell): boolean {
	if (path.some(([r, c]) => r === row && c === col)) return false;
	const last = path[path.length - 1];
	if (!last) return row === 0;
	return path.length % 2 === 1 ? col === last[1] : row === last[0];
}

function makeBreach(tier: Tier, rig: Rig, rng: Rng): BreachLock {
	const size = BREACH_SIZE[tier];
	const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => pick(CODES, rng)));
	const buffer = rigOf(rig.power).buffer + (rig.tools.includes('injector') ? 1 : 0);
	// Walk a legal path through the grid and ask for a stretch of it, so there's always a way
	const path: Cell[] = [];
	while (path.length < buffer) {
		const open: Cell[] = [];
		for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (canPick(path, [r, c])) open.push([r, c]);
		if (open.length === 0) break;
		path.push(pick(open, rng));
	}
	const start = between(0, Math.max(0, path.length - BREACH_NEED[tier]), rng);
	return { kind: 'breach', grid, need: path.slice(start, start + BREACH_NEED[tier]).map(([r, c]) => grid[r][c]), buffer };
}

/** Whether `path` is legal and has the wanted codes in a row. */
export function breachSolved(lock: BreachLock, path: readonly Cell[]): boolean {
	if (path.length > lock.buffer) return false;
	for (let i = 0; i < path.length; i++) if (!canPick(path.slice(0, i), path[i])) return false;
	const codes = path.map(([r, c]) => lock.grid[r]?.[c]);
	return codes.some((_, i) => lock.need.every((code, k) => codes[i + k] === code));
}

const WORDS: Record<Tier, readonly string[]> = {
	1: ['BANANA', 'BUTTER', 'BUBBLE', 'BATMAN', 'MONKEY', 'DONKEY', 'TURKEY', 'COOKIE', 'COFFEE', 'TOFFEE', 'SUMMER', 'WINTER', 'HUNTER', 'SISTER', 'MISTER', 'KITTEN', 'MITTEN', 'BOTTLE', 'BATTLE', 'CASTLE', 'PIRATE', 'DRAGON', 'PICKLE', 'TICKLE', 'NICKEL'],
	2: ['SUNRISE', 'SURFING', 'SURGEON', 'DOLPHIN', 'PUMPKIN', 'NAPKINS', 'PANCAKE', 'PENGUIN', 'PIGEONS', 'CHICKEN', 'KITCHEN', 'KITTENS', 'MITTENS', 'WARRIOR', 'WORRIES', 'FERRARI', 'TEQUILA', 'GORILLA', 'VANILLA', 'VILLAIN', 'CAPTAIN', 'CURTAIN', 'FOREVER', 'FOXTROT', 'RAINBOW'],
	3: ['MIDNIGHT', 'MOONWALK', 'MOONBEAM', 'SUNLIGHT', 'STARLING', 'STARFISH', 'PASSWORD', 'PASSPORT', 'PLATINUM', 'PLATYPUS', 'ELEPHANT', 'ELEVATOR', 'NAVIGATE', 'NOVEMBER', 'DECEMBER', 'REMEMBER', 'CHAMPION', 'CHAMBERS', 'COMPUTER', 'COMPOSER', 'DIAMONDS', 'BLUEBIRD', 'BLACKOUT', 'BLUEBELL', 'LADYBIRD']
};
const WORDS_SHOWN: Record<Tier, number> = { 1: 8, 2: 11, 3: 14 };
export const PASSWORD_TRIES = 4;
/** An extra guess every this many Hacking levels, and from the Skeleton key. */
const TRY_EVERY_LEVELS = 5;
const SKELETON_TRIES = 2;

/** How many letters two words have in the same place. */
export function lettersFit(a: string, b: string): number {
	return [...a].filter((ch, i) => b[i] === ch).length;
}

function makePassword(tier: Tier, rig: Rig, rng: Rng): PasswordLock {
	const words = shuffled(WORDS[tier], rng).slice(0, WORDS_SHOWN[tier]);
	return {
		kind: 'password',
		words: [...words].sort(),
		answer: pick(words, rng),
		guesses: [],
		left: PASSWORD_TRIES + Math.floor(rig.level / TRY_EVERY_LEVELS) + (rig.tools.includes('skeleton') ? SKELETON_TRIES : 0)
	};
}

/** How far off each slider may be. */
const SIGNAL_TOLERANCE: Record<Tier, number> = { 1: 7, 2: 5, 3: 4 };
const HARMONIZER_TOLERANCE = 3;

function makeSignal(tier: Tier, rig: Rig, rng: Rng): SignalLock {
	return {
		kind: 'signal',
		wave: { freq: between(10, 95, rng), amp: between(30, 95, rng), phase: between(0, 99, rng) },
		tolerance: SIGNAL_TOLERANCE[tier] + (rig.tools.includes('harmonizer') ? HARMONIZER_TOLERANCE : 0)
	};
}

/** How close a tuned wave is on each slider. */
export function waveOff(a: Wave, b: Wave): Wave {
	const round = Math.abs(a.phase - b.phase) % 100;
	return { freq: Math.abs(a.freq - b.freq), amp: Math.abs(a.amp - b.amp), phase: Math.min(round, 100 - round) };
}
export function signalMatched(lock: SignalLock, wave: Wave): boolean {
	const off = waveOff(lock.wave, wave);
	return off.freq <= lock.tolerance && off.amp <= lock.tolerance && off.phase <= lock.tolerance;
}

/** The wave's height (-1 to 1) at `x` (0-1) across the screen. */
export function waveY(w: Wave, x: number): number {
	return (w.amp / 100) * Math.sin(2 * Math.PI * ((1 + (w.freq / 100) * 5) * x + w.phase / 100));
}

function makeLock(kind: LockKind, tier: Tier, rig: Rig, rng: Rng): Lock {
	return kind === 'breach' ? makeBreach(tier, rig, rng) : kind === 'password' ? makePassword(tier, rig, rng) : makeSignal(tier, rig, rng);
}

// ── The network ──

export type NodeKind = 'router' | 'phone' | 'laptop' | 'cloud' | 'bank' | 'token' | 'server' | 'mail' | 'cameras';

/** What a personal file is; the writer (content_hack_file.txt) gets `ask`. */
export const PERSONAL_FILES = {
	messages: { name: 'messages.log', label: 'Private messages', ask: 'an excerpt of a private chat between {{char}} and someone they trust, as a log of 8 to 14 short lines like "[23:41] name: text"' },
	notes: { name: 'notes_private.txt', label: 'Private notes', ask: 'a private note {{char}} wrote to themselves and never meant anyone to read: a list, a draft of a message never sent, or a late night ramble, 60 to 130 words' },
	searches: { name: 'history.db', label: 'Search history', ask: 'the search history of one night on {{char}}\'s phone, 9 to 14 lines like "[02:14] what they typed", that tells a story from top to bottom' }
} as const;
export type PersonalFileId = keyof typeof PERSONAL_FILES;

export interface NodeFile {
	/** A PersonalFileId, `mark:<n>` for a mark's authored file, or 'dump'. */
	id: string;
	name: string;
	/** Megabytes, for show and for how long it takes to copy. */
	size: number;
}

export interface HackNode {
	id: string;
	kind: NodeKind;
	label: string;
	host: string;
	lock: LockKind;
	/** Where it sits on the map, 0-100. */
	x: number;
	y: number;
	/** What it leads to. */
	links: string[];
	open: boolean;
	files: NodeFile[];
	/** Money in reach here. */
	balance: number;
	/** The contract's job is done here. */
	objective: boolean;
}

export interface HackLoot {
	money: number;
	/** The share of the account siphoned, 0-100. */
	share: number;
	files: { id: string; nodeId: string }[];
	leech: boolean;
	objective: boolean;
}

/** Everything about a hack under way. Kept on the server; the client gets `hackView`. */
export interface HackState {
	name: string;
	tier: Tier;
	practice: boolean;
	rig: Rig;
	limitMs: number;
	noise: number;
	nodes: HackNode[];
	/** The machine you're on. */
	at: string | null;
	/** The lock you're working on, and whose. */
	lock: { nodeId: string; lock: Lock } | null;
	dogs: Watchdog[];
	loot: HackLoot;
	/** You cleaned the logs on the way. */
	wiped: boolean;
	/** The contract's job, as the terminal names it, if this is one. */
	job: string | null;
}

/** Personal devices by tier: a careful person puts a token between you and their bank. */
function personNodes(name: string, tier: Tier, rng: Rng): Omit<HackNode, 'open' | 'host' | 'objective'>[] {
	const first = name.split(/\s+/)[0];
	const nodes: Omit<HackNode, 'open' | 'host' | 'objective'>[] = [
		{ id: 'router', kind: 'router', label: 'Home router', lock: 'breach', x: 12, y: 50, links: ['phone', 'laptop'], files: [], balance: 0 },
		{ id: 'phone', kind: 'phone', label: `${first}'s phone`, lock: 'signal', x: 42, y: 20, links: [], files: [personal('messages', rng), personal('searches', rng)], balance: 0 },
		{ id: 'laptop', kind: 'laptop', label: `${first}'s laptop`, lock: 'password', x: 42, y: 74, links: ['cloud', tier === 3 ? 'token' : 'bank'], files: [personal('notes', rng)], balance: 0 },
		{ id: 'cloud', kind: 'cloud', label: 'Cloud backup', lock: tier === 1 ? 'signal' : 'password', x: 74, y: 42, links: [], files: [dumpFile(rng)], balance: 0 }
	];
	if (tier === 3) nodes.push({ id: 'token', kind: 'token', label: 'Security token', lock: 'signal', x: 66, y: 82, links: ['bank'], files: [], balance: 0 });
	nodes.push({ id: 'bank', kind: 'bank', label: 'Bank account', lock: 'breach', x: tier === 3 ? 90 : 78, y: 80, links: [], files: [], balance: 0 });
	return nodes;
}

const personal = (id: PersonalFileId, rng: Rng): NodeFile => ({ id, name: PERSONAL_FILES[id].name, size: between(2, 9, rng) });
const dumpFile = (rng: Rng): NodeFile => ({ id: 'dump', name: 'full_dump.zip', size: between(12, 20, rng) });

/** A mark's network by tier; its authored files are spread over the machines that hold files. */
function markNodes(files: readonly { name: string }[], tier: Tier, rng: Rng): Omit<HackNode, 'open' | 'host' | 'objective'>[] {
	const own = files.map((f, i) => ({ id: `mark:${i}`, name: f.name, size: between(2, 8, rng) }));
	if (tier === 1) {
		return [
			{ id: 'edge', kind: 'router', label: 'Shop wifi', lock: 'breach', x: 14, y: 50, links: ['office', 'till'], files: [], balance: 0 },
			{ id: 'office', kind: 'laptop', label: 'Office computer', lock: 'password', x: 48, y: 22, links: ['records'], files: own, balance: 0 },
			{ id: 'records', kind: 'server', label: 'Customer records', lock: 'signal', x: 84, y: 26, links: [], files: [dumpFile(rng)], balance: 0 },
			{ id: 'till', kind: 'bank', label: 'Business account', lock: 'signal', x: 58, y: 78, links: [], files: [], balance: 0 }
		];
	}
	if (tier === 2) {
		return [
			{ id: 'edge', kind: 'router', label: 'Firewall', lock: 'breach', x: 10, y: 50, links: ['web', 'cams'], files: [], balance: 0 },
			{ id: 'cams', kind: 'cameras', label: 'Security desk', lock: 'signal', x: 34, y: 84, links: [], files: [], balance: 0 },
			{ id: 'web', kind: 'server', label: 'Web server', lock: 'password', x: 38, y: 34, links: ['mail', 'records'], files: [], balance: 0 },
			{ id: 'mail', kind: 'mail', label: 'Mail server', lock: 'signal', x: 66, y: 16, links: [], files: own, balance: 0 },
			{ id: 'records', kind: 'server', label: 'Database', lock: 'breach', x: 66, y: 56, links: ['accounts'], files: [dumpFile(rng)], balance: 0 },
			{ id: 'accounts', kind: 'bank', label: 'Accounts', lock: 'password', x: 90, y: 78, links: [], files: [], balance: 0 }
		];
	}
	return [
		{ id: 'edge', kind: 'router', label: 'Perimeter firewall', lock: 'breach', x: 8, y: 50, links: ['gate'], files: [], balance: 0 },
		{ id: 'gate', kind: 'token', label: 'Gatekeeper', lock: 'signal', x: 27, y: 50, links: ['mail', 'cams', 'core'], files: [], balance: 0 },
		{ id: 'mail', kind: 'mail', label: 'Executive mail', lock: 'password', x: 46, y: 16, links: [], files: own, balance: 0 },
		{ id: 'cams', kind: 'cameras', label: 'Control room', lock: 'signal', x: 46, y: 86, links: [], files: [], balance: 0 },
		{ id: 'core', kind: 'server', label: 'Core server', lock: 'breach', x: 58, y: 50, links: ['records', 'vault'], files: [], balance: 0 },
		{ id: 'records', kind: 'server', label: 'Records', lock: 'password', x: 85, y: 24, links: [], files: [dumpFile(rng)], balance: 0 },
		{ id: 'vault', kind: 'bank', label: 'Vault ledger', lock: 'breach', x: 86, y: 76, links: [], files: [], balance: 0 }
	];
}

/** The first watchdog wakes after this long; they're spread over the time the trace allows. */
const FIRST_DOG_MS = 35_000;
const DOGS: Record<Tier, number> = { 1: 1, 2: 2, 3: 3 };

function makeDogs(tier: Tier, limitMs: number, rng: Rng): Watchdog[] {
	const span = (limitMs * 0.8 - FIRST_DOG_MS) / DOGS[tier];
	return Array.from({ length: DOGS[tier] }, (_, i) => ({ pid: between(1000, 9899, rng) + i, at: Math.round(FIRST_DOG_MS + span * (i + rng() * 0.8)), killed: false }));
}

export interface HackTarget {
	name: string;
	tier: Tier;
	/** What's in the account. */
	balance: number;
	/** A mark's authored files; null for a person. */
	files: readonly { name: string }[] | null;
	job: string | null;
	practice?: boolean;
}

/** Connect to a target: its network, the locks still to be made, the trace set running. */
export function startHack(target: HackTarget, rig: Rig, rng: Rng = Math.random): HackState {
	const { tier, practice = false } = target;
	const plain = target.files ? markNodes(target.files, tier, rng) : personNodes(target.name, tier, rng);
	const subnet = `10.${between(2, 250, rng)}.${between(2, 250, rng)}`;
	// A contract's job is on a person's phone, or a mark's mail or records
	const jobAt = target.job === null ? null : target.files ? (tier === 1 ? 'records' : pick(['records', 'mail'], rng)) : 'phone';
	const nodes = plain.map((n, i) => ({
		...n,
		host: `${subnet}.${10 + i * between(3, 9, rng)}`,
		balance: n.kind === 'bank' ? target.balance : 0,
		objective: n.id === jobAt,
		open: false
	}));
	const limitMs = practice ? PRACTICE_TRACE_MS : traceMs(rig);
	return {
		name: target.name,
		tier,
		practice,
		rig,
		limitMs,
		noise: 0,
		nodes,
		at: null,
		lock: null,
		dogs: makeDogs(tier, practice ? TRACE_MS : limitMs, rng),
		loot: { money: 0, share: 0, files: [], leech: false, objective: false },
		wiped: false,
		job: target.job
	};
}

/** Machines you can go for: the edge, and whatever an open one leads to. */
export function reachable(nodes: readonly { id: string; open: boolean; links: readonly string[] }[]): Set<string> {
	const ids = new Set<string>(nodes.length > 0 ? [nodes[0].id] : []);
	for (const n of nodes) if (n.open) for (const link of n.links) ids.add(link);
	return ids;
}

// ── What you do in there ──

/** How much of an account to take at once. More is noticed more. */
export const SIPHON_SHARES = [10, 25, 50, 100] as const;

/** How long something takes on this rig, in ms (the client shows it copying before it asks). */
export const jobMs = {
	file: (size: number, power: number) => Math.round((1500 + size * 350) / rigOf(power).speed),
	siphon: (power: number) => Math.round(6000 / rigOf(power).speed),
	wipe: (power: number) => Math.round(7000 / rigOf(power).speed),
	leech: (power: number) => Math.round(4000 / rigOf(power).speed),
	objective: (power: number) => Math.round(6000 / rigOf(power).speed)
} as const;

export type HackStep =
	| { do: 'connect'; node: string }
	| { do: 'back' }
	| { do: 'breach'; path: Cell[] }
	| { do: 'guess'; word: string }
	| { do: 'tune'; wave: Wave }
	| { do: 'zeroday' }
	| { do: 'smoke' }
	| { do: 'kill'; pid: number }
	| { do: 'wipe' }
	| { do: 'grab'; file: string }
	| { do: 'siphon'; share: number }
	| { do: 'leech' }
	| { do: 'job' };

export interface HackLine {
	text: string;
	tone: 'good' | 'bad' | 'plain';
}

export type HackResult = { error: string } | { state: HackState; lines: HackLine[]; used?: SupplyId };

/** One thing you do, `elapsed` ms in. Pure: gives the state after it, or why it can't be done. */
export function hackStep(before: HackState, step: HackStep, elapsed: number, rng: Rng = Math.random): HackResult {
	const s = structuredClone(before);
	const lines: HackLine[] = [];
	const say = (text: string, tone: HackLine['tone'] = 'plain') => lines.push({ text, tone });
	const done = (used?: SupplyId): HackResult => ({ state: s, lines, used });
	const here = s.nodes.find((n) => n.id === s.at);

	const openNode = (id: string) => {
		const node = s.nodes.find((n) => n.id === id)!;
		node.open = true;
		s.at = id;
		s.lock = null;
		say(`ACCESS GRANTED  ${node.label} (${node.host})`, 'good');
		if (node.kind === 'cameras') {
			s.noise += NOISE.cameras;
			say('Feeds looped. Whoever is watching is watching yesterday.', 'good');
		}
	};
	const relock = () => {
		const node = s.nodes.find((n) => n.id === s.lock!.nodeId)!;
		s.lock = { nodeId: node.id, lock: makeLock(node.lock, s.tier, s.rig, rng) };
	};

	switch (step.do) {
		case 'connect': {
			const node = s.nodes.find((n) => n.id === step.node);
			if (!node || !reachable(s.nodes).has(node.id)) return { error: 'no route to host' };
			if (node.open) {
				s.at = node.id;
				s.lock = null;
				say(`On ${node.label} (${node.host})`);
				return done();
			}
			// Coming back to the lock you left finds it as it was
			if (s.lock?.nodeId === node.id) return done();
			s.lock = { nodeId: node.id, lock: makeLock(node.lock, s.tier, s.rig, rng) };
			say(`${node.host} answers. Locked: ${LOCK_LABEL[node.lock].toLowerCase()}.`);
			return done();
		}
		case 'back':
			s.lock = null;
			return done();
		case 'breach': {
			if (s.lock?.lock.kind !== 'breach') return { error: 'nothing to breach' };
			if (breachSolved(s.lock.lock, step.path)) openNode(s.lock.nodeId);
			else {
				s.noise += NOISE.breachFailed;
				say('Sequence rejected. The grid reshuffled, and somebody noticed.', 'bad');
				relock();
			}
			return done();
		}
		case 'guess': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'password') return { error: 'nothing is asking for a password' };
			const word = step.word.toUpperCase();
			if (!lock.words.includes(word)) return { error: 'not one of the candidates' };
			if (lock.guesses.some((g) => g.word === word)) return { error: 'already tried that one' };
			if (word === lock.answer) {
				say(`${word}: accepted`, 'good');
				openNode(s.lock!.nodeId);
				return done();
			}
			const hits = lettersFit(word, lock.answer);
			lock.guesses.push({ word, hits });
			lock.left -= 1;
			s.noise += NOISE.wrongPassword;
			say(`${word}: denied, ${hits} of ${word.length} letters in place`, 'bad');
			if (lock.left <= 0) {
				s.noise += NOISE.lockedOut;
				say('Locked out. The password was changed.', 'bad');
				relock();
			}
			return done();
		}
		case 'tune': {
			if (s.lock?.lock.kind !== 'signal') return { error: 'no signal to lock on to' };
			if (signalMatched(s.lock.lock, step.wave)) openNode(s.lock.nodeId);
			else {
				s.noise += NOISE.mistuned;
				say('Out of tune. They heard the static.', 'bad');
			}
			return done();
		}
		case 'zeroday': {
			if (!s.lock) return { error: 'connect to something locked first' };
			say('Zero-day running. The lock never knew.', 'good');
			openNode(s.lock.nodeId);
			return done('zeroday');
		}
		case 'smoke':
			// Only as far as it can clear, so an early one isn't banked
			s.noise -= Math.min(-NOISE.smoke, traceAt(s, elapsed));
			say('Smoke out. They are chasing someone in another country.', 'good');
			return done('smoke');
		case 'kill': {
			const dog = s.dogs.find((d) => d.pid === step.pid && !d.killed && elapsed >= d.at && elapsed < d.at + WATCHDOG_MS);
			if (!dog) return { error: `kill: (${step.pid}) no such process` };
			dog.killed = true;
			say(`watchdog ${dog.pid} terminated`, 'good');
			return done();
		}
		case 'wipe':
			if (!here?.open) return { error: 'connect to a machine first' };
			if (s.wiped) return { error: 'the logs are already clean' };
			s.wiped = true;
			say('Logs wiped. You were never here.', 'good');
			return done();
		case 'grab': {
			const file = here?.open ? here.files.find((f) => f.id === step.file) : undefined;
			if (!here || !file) return { error: 'no such file' };
			if (s.loot.files.some((f) => f.id === file.id)) return { error: 'you already have it' };
			s.loot.files.push({ id: file.id, nodeId: here.id });
			say(`${file.name} copied (${file.size} MB)`, 'good');
			return done();
		}
		case 'siphon': {
			if (!here?.open || here.kind !== 'bank') return { error: 'no account here' };
			if (s.loot.share > 0) return { error: 'the bank only lets one transfer through' };
			if (!(SIPHON_SHARES as readonly number[]).includes(step.share)) return { error: `take ${SIPHON_SHARES.join(', ')} percent` };
			s.loot.share = step.share;
			s.loot.money = Math.round((here.balance * step.share) / 100);
			here.balance -= s.loot.money;
			say(`${s.loot.money.toLocaleString('en-US')} moved through eleven countries, to you`, 'good');
			return done();
		}
		case 'leech':
			if (!here?.open || here.kind !== 'bank') return { error: 'a leech needs a bank account' };
			if (s.loot.leech) return { error: 'there is one on it already' };
			s.loot.leech = true;
			say('Leech attached. It feeds once a day.', 'good');
			return done('leech');
		case 'job':
			if (!s.job) return { error: 'you have no job here' };
			if (!here?.open || !here.objective) return { error: 'not on this machine' };
			if (s.loot.objective) return { error: 'already done' };
			s.loot.objective = true;
			say('Job done. Get out alive and it pays.', 'good');
			return done();
	}
}

// ── What the client sees ──

export type LockView = BreachLock | Omit<PasswordLock, 'answer'> | SignalLock;
export interface HackNodeView extends Omit<HackNode, 'files' | 'balance'> {
	/** Whether you can go for it now; the rest are shapes in the dark. */
	near: boolean;
	files: (NodeFile & { taken: boolean })[];
	balance: number | null;
}
export interface HackView {
	name: string;
	tier: Tier;
	practice: boolean;
	power: number;
	tools: readonly ToolId[];
	limitMs: number;
	noise: number;
	dogs: Watchdog[];
	/** Ms since you connected, as of this answer. */
	elapsed: number;
	nodes: HackNodeView[];
	at: string | null;
	lock: { nodeId: string; lock: LockView } | null;
	loot: HackLoot;
	wiped: boolean;
	job: string | null;
}

/** The hack without what you haven't found out: passwords, and what's on closed machines. */
export function hackView(s: HackState, elapsed: number): HackView {
	const near = reachable(s.nodes);
	let lock: HackView['lock'] = null;
	if (s.lock) {
		if (s.lock.lock.kind === 'password') {
			const { kind, words, guesses, left } = s.lock.lock;
			lock = { nodeId: s.lock.nodeId, lock: { kind, words, guesses, left } };
		} else lock = { nodeId: s.lock.nodeId, lock: s.lock.lock };
	}
	return {
		name: s.name,
		tier: s.tier,
		practice: s.practice,
		power: s.rig.power,
		tools: s.rig.tools,
		limitMs: s.limitMs,
		noise: s.noise,
		dogs: s.dogs,
		elapsed,
		nodes: s.nodes.map((n) => ({
			...n,
			label: near.has(n.id) ? n.label : 'Unknown',
			objective: n.open && n.objective,
			near: near.has(n.id),
			files: n.open ? n.files.map((f) => ({ ...f, taken: s.loot.files.some((l) => l.id === f.id) })) : [],
			balance: n.open && n.kind === 'bank' ? n.balance : null
		})),
		at: s.at,
		lock,
		loot: s.loot,
		wiped: s.wiped,
		job: s.job
	};
}

// ── Targets ──

/** How careful a person is, the same all their life: most are soft. */
export function personTier(gameId: number, characterId: number): Tier {
	const roll = seeded('hack-tier', gameId, characterId)();
	return roll < 0.55 ? 1 : roll < 0.87 ? 2 : 3;
}

/** What's in the account this week, before anything you've taken. */
const PERSON_BALANCE: Record<Tier, readonly [number, number]> = { 1: [105, 390], 2: [360, 1020], 3: [900, 2100] };
const MARK_BALANCE: Record<Tier, readonly [number, number]> = { 1: [120, 270], 2: [390, 900], 3: [1050, 2250] };

export function accountBalance(gameId: number, key: string, tier: Tier, day: number, isMark: boolean): number {
	const [min, max] = (isMark ? MARK_BALANCE : PERSON_BALANCE)[tier];
	return Math.round(min + seeded('hack-balance', gameId, key, weekOf(day))() * (max - min));
}

/** Days before you can go back in: changed passwords if they noticed, a short wait if not. */
export const COOLDOWN_DAYS = { person: 3, mark: 7, noticed: 10 } as const;

/** Game time a hack takes, scouting and covering your tracks included. */
export const HACK_MINUTES: Record<Tier, number> = { 1: 60, 2: 90, 3: 120 };

/** Hacking experience: for the hack, and for each machine opened. Getting traced pays for the machines only. */
export const HACK_XP: Record<Tier, number> = { 1: 20, 2: 35, 3: 55 };
export const XP_PER_NODE = 5;

/** Police heat a hack brings, and being traced on top. */
export const HACK_HEAT: Record<Tier, number> = { 1: 3, 2: 6, 3: 10 };
export const TRACED_HEAT = 12;
/** Notoriety for one that worked. */
export const HACK_NOTORIETY: Record<Tier, number> = { 1: 0.2, 2: 0.5, 3: 1.5 };

/** Traced: the chance the police are at your door, by tier and by heat. */
export const RAID_CHANCE: Record<Tier, number> = { 1: 0.05, 2: 0.12, 3: 0.2 };
export const RAID_PER_HEAT = 0.004;
export const RAID_FINE: Record<Tier, number> = { 1: 300, 2: 900, 3: 2500 };
export const raidChance = (tier: Tier, heat: number) => RAID_CHANCE[tier] + heat * RAID_PER_HEAT;

/** The chance they notice afterwards, from what you took. */
export const NOTICE_BY_SHARE: Record<number, number> = { 0: 0.06, 10: 0.08, 25: 0.2, 50: 0.45, 100: 0.85 };
const WIPED_NOTICE = 0.5;
const MOLE_NOTICE = 0.6;
export function noticeChance(share: number, wiped: boolean, tools: readonly ToolId[]): number {
	return (NOTICE_BY_SHARE[share] ?? 0) * (wiped ? WIPED_NOTICE : 1) * (tools.includes('mole') ? MOLE_NOTICE : 1);
}
export const NOTICED_HEAT = 6;

/** They noticed, and they know you: the chance they work out it was you. */
export const SUSPECT_CHANCE = 0.3;
export const SUSPECT_PER_LEVEL = 0.02;
export const suspectChance = (level: number) => Math.max(0.05, SUSPECT_CHANCE - SUSPECT_PER_LEVEL * level);
/** What it does to how close you are. */
export const FOUND_OUT_POINTS = -60;
/** Days a hacked person keeps talking about it. */
export const HACK_TALK_DAYS = 10;

// ── On Lens ──

/** What somebody posts about on Lens after a hack. Never blackmail: that stays quiet. */
export type HackNews = 'hacked' | 'you' | 'leaked';
/** The chance they post about it. */
export const HACK_POST_CHANCE: Record<HackNews, number> = { hacked: 0.6, you: 0.75, leaked: 0.6 };
/** What the writer is told such a post is (`kind` in content_social_post.txt). `{{other}}` is you. */
export const HACK_POST_LINES: Record<HackNews, string> = {
	hacked: 'Somebody hacked {{char}}, they just found out, and they have no idea who did it. They tell everyone: angry, shaken or joking about it, whatever fits {{char}}. They accuse nobody.',
	you: "Calling out {{other}}, by name, for hacking them. {{char}} found out it was {{other}}, somebody they know, and wants everyone to hear it: angry or hurt, whatever fits {{char}}. It's about what {{other}} did, no threats.",
	leaked: "Somebody put {{char}}'s secret online and everyone has read it. {{char}} doesn't know who did it. They post about it being out: upset, defiant or laughing it off, whatever fits {{char}}, without spelling the secret out again."
};

// ── Leeches ──

/** What a leech brings in a day, and the chance each day that it's found. */
export const LEECH_DAILY: Record<Tier, readonly [number, number]> = { 1: [5, 10], 2: [14, 22], 3: [27, 45] };
export const LEECH_FOUND_CHANCE = 0.05;

// ── What you've stolen ──

/** Game hours a slow computer needs to decrypt one file, by how careful its owner is. */
const DECRYPT_HOURS: Record<Tier, number> = { 1: 3, 2: 6, 3: 12 };
/** Minutes it takes yours. Files are done one after the other. */
export const decryptMinutes = (tier: Tier, power: number) => Math.round((DECRYPT_HOURS[tier] * 60) / rigOf(power).speed);

/** What the brokers on Undertow pay for a file, before the day's demand. */
export const FILE_VALUE = {
	/** Little to a broker: a private life is only worth much to its owner (BLACKMAIL_TIMES). */
	secret: { 1: [20, 55], 2: [55, 120], 3: [110, 225] },
	dump: { 1: [28, 60], 2: [75, 150], 3: [175, 350] },
	/** A mark's own papers: worth a look, and a little money. */
	paper: { 1: [30, 70], 2: [80, 180], 3: [200, 420] }
} as const satisfies Record<string, Record<Tier, readonly [number, number]>>;
export type LootKind = keyof typeof FILE_VALUE;

/** Asking someone for money to keep their secret: this many times what a broker pays. */
export const BLACKMAIL_TIMES = 6;
export const BLACKMAIL_PAYS = 0.5;
export const BLACKMAIL_PER_LEVEL = 0.03;
export const blackmailChance = (level: number) => Math.min(0.85, BLACKMAIL_PAYS + BLACKMAIL_PER_LEVEL * level);
/** They went to the police instead. */
export const BLACKMAIL_HEAT = 14;
export const LEAK_NOTORIETY = 1;

/** Your handle: letters, digits, dashes and underscores. */
export const HANDLE_MAX = 16;
export function cleanHandle(raw: string): string {
	return raw.trim().replace(/[^\w-]/g, '').slice(0, HANDLE_MAX);
}

/** What the forum calls you, by reputation (each hack adds its tier). */
export const HACKER_RANKS = [
	{ label: 'Lurker', min: 0 },
	{ label: 'Script kiddie', min: 2 },
	{ label: 'Operator', min: 10 },
	{ label: 'Ghost', min: 30 },
	{ label: 'Myth', min: 70 }
] as const;
export function hackerRank(rep: number): (typeof HACKER_RANKS)[number] {
	return HACKER_RANKS.findLast((r) => rep >= r.min) ?? HACKER_RANKS[0];
}

/** A stand-in for someone you haven't met: a handset seen nearby. */
export function handsetName(gameId: number, characterId: number): string {
	return `handset-${Math.floor(seeded('handset', gameId, characterId)() * 0xffff).toString(16).padStart(4, '0')}`;
}
/** How many phones of people you don't know are in range each day. */
export const NEARBY_PER_DAY = 3;
