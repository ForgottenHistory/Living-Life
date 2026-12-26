/**
 * Hacking from the home computer, through the Blackout app: breaking into
 * people's devices and the marks in `hackMarks.ts`, one machine at a time,
 * while they trace you. Rules and pure helpers shared by client and server;
 * `hackService` runs it. Everything here is make-believe: the locks are
 * puzzles, not how any real system works.
 *
 * - **A hack is a small network.** You start at its edge; opening a machine
 *   shows what it holds and what it leads to. It's put together anew each time
 *   (`startHack`, from the data in `hackLoot.ts`): which machines are on, what's
 *   on them, and now and then a surprise.
 * - **Each machine has a lock**, one of eight puzzles (`LockKind`): `breach`
 *   (pick codes from a grid, alternating row and column), `password` (guess
 *   from a list, told how many letters fit), `signal` (match a wave), and the
 *   livelier ones in `hackLocks.ts`.
 * - **They hit back**: as you open a machine, somebody may get into yours, and
 *   you have a few seconds to throw them out (`hackAttacks.ts`).
 * - **The trace runs in real time** (`traceAt`). Mistakes add to it, and so
 *   does a watchdog you don't kill in time. At 100 you're traced: everything
 *   you took is lost. Leave with `disconnect` before that and it's yours.
 * - **The computer matters**: its power decides which targets it can take on
 *   (`tier`), how long a trace takes, how fast files copy and decrypt, how many codes fit
 *   in the breach buffer and how many leeches it can run.
 */
import { COMPUTERS } from './computer';
import { weekOf } from './finance';
import { ATTACKS, DOORMAN_STOPS, attackOver, planAttacks, type Attack, type AttackPlan } from './hackAttacks';
import {
	canStep,
	caught,
	circuitSolved,
	crossed,
	echoOf,
	echoView,
	inGap,
	makeCircuit,
	makeEcho,
	makeSpin,
	makeStream,
	makeTripwire,
	stepOn,
	tripwireView,
	type CircuitLock,
	type EchoLock,
	type EchoView,
	type SpinLock,
	type TripwireLock,
	type StreamLock,
	type TripwireView
} from './hackLocks';
import {
	ABOUT_YOU,
	BAIT,
	BAIT_LABELS,
	HIDDEN_LABELS,
	INTRUDERS,
	KIT,
	MARK_BULK,
	MOMENTS,
	PAPERS,
	PERSONAL_FILES,
	PERSON_BULK,
	PHOTO,
	TIP,
	personalFile,
	type Bulk,
	type Moment
} from './hackLoot';
import { getSlip, type SlipId } from './hackOpenings';
import { seeded } from './news';

export const HACK_APP_NAME = 'Blackout';

export type Tier = 1 | 2 | 3;

// ── Your rig ──

/** What the computer's power (1-3) gives you. */
export const RIG: Record<number, { time: number; speed: number; buffer: number; slots: number }> = {
	1: { time: 1, speed: 1, buffer: 5, slots: 1 },
	2: { time: 1.15, speed: 1.6, buffer: 6, slots: 3 },
	3: { time: 1.3, speed: 2.4, buffer: 7, slots: 6 }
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
export type ToolId =
	| 'vpn' | 'mesh' | 'skeleton' | 'crib' | 'keylogger' | 'passkey' | 'injector' | 'harmonizer' | 'mole'
	| 'surge' | 'pitch' | 'shoes' | 'molasses' | 'tailwind' | 'doorman' | 'backfire' | 'autopilot' | 'blackwall';
/** One-use software. */
export type SupplyId = 'smoke' | 'zeroday' | 'leech' | 'eject';

export interface Rig {
	power: number;
	level: number;
	tools: readonly ToolId[];
	heat: number;
}

// ── The trace ──

/** Milliseconds until you're traced, before anything helps. */
export const TRACE_MS = 200_000;
/** Better guarded targets find you sooner. */
export const TRACE_TIER: Record<Tier, number> = { 1: 1, 2: 0.95, 3: 0.85 };
/** Each Hacking level adds this share. */
export const TRACE_PER_LEVEL = 0.02;
/** The VPN and the mesh add this share (the best one you own counts). */
export const TRACE_TOOL: Partial<Record<ToolId, number>> = { vpn: 0.15, mesh: 0.3 };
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
	/** The power came on before the circuit was closed. */
	blown: 8,
	wrongEcho: 5,
	tripped: 5,
	missedGap: 4,
	/** Grabbed the wrong codes from a stream, or none in time. */
	lostStream: 5,
	/** They got into your computer, or you threw them out. */
	attacked: 14,
	repelled: -4,
	/** Threw them out with Backfire. */
	backfired: -12,
	watchdog: 14,
	smoke: -30,
	/** Taking over a camera system blinds whoever is looking. */
	cameras: -15
} as const;

export function traceMs(rig: Rig, tier: Tier): number {
	const tool = Math.max(0, ...rig.tools.map((t) => TRACE_TOOL[t] ?? 0));
	return Math.round(TRACE_MS * TRACE_TIER[tier] * rigOf(rig.power).time * (1 + TRACE_PER_LEVEL * rig.level) * (1 + tool) * (1 - (TRACE_HEAT_CUT * rig.heat) / 100));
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
/** How soon after an attack a watchdog that had to wait wakes. */
const DOG_AFTER_MS = 2_000;

/** How far along the trace is, 0-100, `elapsed` ms after connecting. */
export function traceAt(s: { limitMs: number; noise: number; dogs: readonly Watchdog[]; attack?: Attack | null }, elapsed: number): number {
	const bitten = s.dogs.filter((d) => !d.killed && elapsed >= d.at + WATCHDOG_MS).length;
	const lost = s.attack && attackOver(s.attack, elapsed) ? NOISE.attacked : 0;
	return Math.max(0, Math.min(100, (elapsed / s.limitMs) * 100 + s.noise + bitten * NOISE.watchdog + lost));
}

// ── Locks ──

export type LockKind = 'breach' | 'password' | 'signal' | CircuitLock['kind'] | EchoLock['kind'] | TripwireLock['kind'] | SpinLock['kind'] | StreamLock['kind'];
export const LOCK_LABEL: Record<LockKind, string> = {
	breach: 'Memory grid',
	password: 'Password',
	signal: 'Encrypted signal',
	circuit: 'Circuit',
	echo: 'Echo',
	tripwire: 'Tripwires',
	spin: 'Spin lock',
	stream: 'Data stream'
};
/** Software that opens some locks for you. */
const OPENERS: readonly { tool: ToolId; locks: readonly LockKind[]; line: string }[] = [
	{ tool: 'passkey', locks: ['password', 'echo'], line: 'asks a question. It gets the right answer.' },
	{ tool: 'autopilot', locks: ['stream', 'spin'], line: 'never saw you coming. You barely looked up.' }
];
/** Locks of a kind. A hack deals from each in turn, so what you know, solve and do with your hands all come up. */
const LOCK_FAMILIES: readonly (readonly LockKind[])[] = [
	['password', 'echo'],
	['breach', 'circuit', 'tripwire'],
	['signal', 'spin', 'stream']
];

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
export type Lock = BreachLock | PasswordLock | SignalLock | CircuitLock | EchoLock | TripwireLock | SpinLock | StreamLock;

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
/** The share of the candidates a Keylogger leaves. */
const KEYLOGGER_WORDS = 0.5;

/** How many letters two words have in the same place. */
export function lettersFit(a: string, b: string): number {
	return [...a].filter((ch, i) => b[i] === ch).length;
}

function makePassword(tier: Tier, rig: Rig, rng: Rng): PasswordLock {
	const words = shuffled(WORDS[tier], rng).slice(0, Math.ceil(WORDS_SHOWN[tier] * (rig.tools.includes('keylogger') ? KEYLOGGER_WORDS : 1)));
	return {
		kind: 'password',
		words: [...words].sort(),
		answer: pick(words, rng),
		guesses: [],
		left: PASSWORD_TRIES + Math.floor(rig.level / TRY_EVERY_LEVELS) + (rig.tools.includes('skeleton') ? SKELETON_TRIES : 0)
	};
}

/** The candidates that your guesses have ruled out. */
export function ruledOut(lock: Pick<PasswordLock, 'words' | 'guesses'>): string[] {
	return lock.words.filter((w) => lock.guesses.some((g) => g.word !== w && lettersFit(w, g.word) !== g.hits));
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

const LOCK_MAKERS: Record<LockKind, (tier: Tier, rig: Rig, rng: Rng) => Lock> = {
	breach: makeBreach,
	password: makePassword,
	signal: makeSignal,
	circuit: makeCircuit,
	echo: makeEcho,
	tripwire: makeTripwire,
	spin: makeSpin,
	stream: (tier, rig, rng) => makeStream(tier, rig, rng)
};
function makeLock(kind: LockKind, tier: Tier, rig: Rig, rng: Rng): Lock {
	return LOCK_MAKERS[kind](tier, rig, rng);
}

// ── The network ──

export type NodeKind =
	| 'router' | 'phone' | 'laptop' | 'cloud' | 'bank' | 'token' | 'server' | 'mail' | 'cameras'
	| 'oldphone' | 'tablet' | 'watch' | 'console' | 'car' | 'home' | 'nas' | 'work' | 'room';

export interface NodeFile {
	/** A PersonalFileId, `mark:<n>` for a mark's authored file, `paper:<id>` for one still to be written, `dump:<id>`, KIT or TIP. */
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
	/** What you notice on opening it. */
	moment?: Moment;
	/** Not on the map until you're on the machine that leads to it. */
	hidden?: boolean;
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
	/** What the scanner calls them, until you're in and know better. */
	alias: string | null;
	/** What went wrong to let you in, and the machine that put you on (hackOpenings.ts). */
	slip: SlipId | null;
	entry: string | null;
	/** The opening it came from (`hack_openings`): gone once you've used it. */
	openingId: number | null;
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
	/** Somebody in your computer right now, and who's still to come. */
	attack: Attack | null;
	attacks: AttackPlan[];
}

/** A machine before it's laid out: what it is, and which one leads to it (null for the edge). */
interface Machine {
	id: string;
	kind: NodeKind;
	label: string;
	parent: string | null;
	files: NodeFile[];
	moment?: Moment;
	hidden?: boolean;
}
const machine = (id: string, kind: NodeKind, label: string, parent: string | null): Machine => ({ id, kind, label, parent, files: [] });

/** What people own besides a phone and a laptop, and what each hangs off. */
const GADGETS: readonly { id: string; kind: NodeKind; label: string; parent: string }[] = [
	{ id: 'tablet', kind: 'tablet', label: 'Tablet', parent: 'laptop' },
	{ id: 'watch', kind: 'watch', label: 'Smartwatch', parent: 'phone' },
	{ id: 'console', kind: 'console', label: 'Game console', parent: 'router' },
	{ id: 'car', kind: 'car', label: 'Car', parent: 'phone' },
	{ id: 'home', kind: 'home', label: 'Smart speaker', parent: 'router' },
	{ id: 'doorbell', kind: 'cameras', label: 'Doorbell camera', parent: 'router' },
	{ id: 'oldphone', kind: 'oldphone', label: 'Old phone', parent: 'laptop' },
	{ id: 'work', kind: 'work', label: 'Work laptop', parent: 'laptop' },
	{ id: 'nas', kind: 'nas', label: 'Hard drive at home', parent: 'laptop' },
	{ id: 'cloud', kind: 'cloud', label: 'Cloud backup', parent: 'phone' }
];
/** How many of those somebody owns, and how many are on at a time. */
const GADGETS_OWNED = 5;
const GADGETS_ON: readonly [number, number] = [1, 3];

/** A person's machines. What they own stays theirs; which of it is on, and what leads to the bank, is up to the day. */
function personMachines(who: Owner, tier: Tier, rng: Rng): Machine[] {
	const owned = shuffled(GADGETS, seeded('hack-gadgets', who.key)).slice(0, GADGETS_OWNED);
	const on = shuffled(owned, rng).slice(0, between(...GADGETS_ON, rng));
	const machines = [
		machine('router', 'router', 'Home router', null),
		machine('phone', 'phone', `${who.first}'s phone`, 'router'),
		machine('laptop', 'laptop', `${who.first}'s laptop`, 'router'),
		...on.map((g) => machine(g.id, g.kind, g.label, g.parent))
	];
	// A careful person puts a token between you and their bank
	const via = pick(['phone', 'laptop', ...on.filter((g) => g.kind === 'cloud' || g.kind === 'tablet').map((g) => g.id)], rng);
	if (tier === 3) machines.push(machine('token', 'token', 'Security token', via));
	machines.push(machine('bank', 'bank', 'Bank account', tier === 3 ? 'token' : via));
	return machines;
}

/** Practice: a machine for every kind of lock. */
const PRACTICE_MACHINES: readonly Machine[] = [
	machine('edge', 'router', 'Front door', null),
	machine('office', 'laptop', 'Old laptop', 'edge'),
	machine('console', 'console', 'Game console', 'edge'),
	machine('phone', 'oldphone', 'Old phone', 'edge'),
	machine('server', 'server', 'Spare server', 'office'),
	machine('mail', 'mail', 'Junk mail', 'office'),
	machine('watch', 'watch', 'Broken watch', 'console'),
	machine('till', 'bank', 'Play money', 'phone')
];

/** A mark's machines by tier, with its own odd ones (`rooms`) among them. */
function markMachines(rooms: readonly string[], tier: Tier, rng: Rng): Machine[] {
	const room = rooms.length > 0 ? pick(rooms, rng) : null;
	const own = (parent: string) => (room ? [machine('room', 'room', room, parent)] : []);
	if (tier === 1) {
		const back = pick(['office', 'edge'], rng);
		return [
			machine('edge', 'router', pick(['Shop wifi', 'Guest wifi', 'The router behind the till'], rng), null),
			machine('office', 'laptop', 'Office computer', 'edge'),
			...own(pick(['edge', 'office'], rng)),
			machine('records', 'server', 'Customer records', back),
			machine('till', 'bank', 'Business account', back === 'edge' ? 'office' : pick(['edge', 'office'], rng))
		];
	}
	if (tier === 2) {
		return [
			machine('edge', 'router', 'Firewall', null),
			machine('web', 'server', 'Web server', 'edge'),
			...(rng() < 0.6 ? [machine('cams', 'cameras', 'Security desk', 'edge')] : []),
			machine('mail', 'mail', 'Mail server', pick(['web', 'edge'], rng)),
			...own(pick(['web', 'mail'], rng)),
			machine('records', 'server', 'Database', 'web'),
			machine('accounts', 'bank', 'Accounts', pick(['records', 'mail'], rng))
		];
	}
	return [
		machine('edge', 'router', 'Perimeter firewall', null),
		machine('gate', 'token', 'Gatekeeper', 'edge'),
		machine('mail', 'mail', 'Executive mail', 'gate'),
		...(rng() < 0.6 ? [machine('cams', 'cameras', 'Control room', 'gate')] : []),
		machine('core', 'server', 'Core server', 'gate'),
		...own(pick(['core', 'mail'], rng)),
		machine('records', 'server', 'Records', pick(['core', 'mail'], rng)),
		machine('vault', 'bank', 'Vault ledger', 'core')
	];
}

// ── What's on them ──

/** Which machine gets a file that may be on several: one of those with the least on it. */
function placeFor(kinds: readonly NodeKind[], machines: readonly Machine[], rng: Rng): Machine | null {
	const fits = machines.filter((m) => kinds.includes(m.kind));
	const least = Math.min(...fits.map((m) => m.files.length));
	return fits.length > 0 ? pick(fits.filter((m) => m.files.length === least), rng) : null;
}

/** Each number of private files, or papers, by how often it comes up. */
const FILES_FOUND: readonly [number, number][] = [[1, 0.15], [2, 0.35], [3, 0.35], [4, 0.15]];
const PAPERS_FOUND: readonly [number, number][] = [[1, 0.4], [2, 0.45], [3, 0.15]];
function weighted(weights: readonly [number, number][], rng: Rng): number {
	let left = rng();
	return (weights.find(([, w]) => (left -= w) < 0) ?? weights[0])[0];
}
/** How often there's a pile of data, a file about you, a photo when they can have one, an authored paper when there's one you haven't had. */
const BULK_CHANCE = 0.65;
const ABOUT_YOU_CHANCE = 0.25;
const PHOTO_CHANCE = 0.5;
const AUTHORED_CHANCE = 0.6;

/** Things you haven't had lately first, in a random order. */
const fresh = <T>(ids: readonly T[], seen: (id: T) => boolean, rng: Rng): T[] => {
	const order = shuffled(ids, rng);
	return [...order.filter((id) => !seen(id)), ...order.filter(seen)];
};

function addBulk(bulk: Record<string, Bulk>, machines: readonly Machine[], seen: ReadonlySet<string>, rng: Rng): void {
	for (const id of fresh(Object.keys(bulk), (b) => seen.has(`dump:${b}`), rng)) {
		const at = placeFor(bulk[id].on, machines, rng);
		if (!at) continue;
		at.files.push({ id: `dump:${id}`, name: bulk[id].name, size: between(12, 20, rng) });
		return;
	}
}

function fillPerson(machines: readonly Machine[], target: HackTarget, seen: ReadonlySet<string>, rng: Rng): void {
	let left = weighted(FILES_FOUND, rng);
	const put = (id: string, name: string, on: readonly NodeKind[]) => {
		const at = placeFor(on, machines, rng);
		at?.files.push({ id, name, size: between(2, 9, rng) });
		return at !== null;
	};
	if (target.you && !seen.has('about_you') && rng() < ABOUT_YOU_CHANCE && put('about_you', `${target.you}.txt`, ABOUT_YOU.on)) left--;
	// Each photo is another one, so having had one doesn't matter
	if (target.photo && left > 0 && rng() < PHOTO_CHANCE && put('photo', pick(PHOTO.names, rng), PHOTO.on)) left--;
	for (const id of fresh(Object.keys(PERSONAL_FILES), (f) => seen.has(f), rng)) {
		if (left <= 0) break;
		const file = personalFile(id);
		if (put(id, pick(file.names, rng), file.on)) left--;
	}
	if (rng() < BULK_CHANCE) addBulk(PERSON_BULK, machines, seen, rng);
}

function fillMark(machines: readonly Machine[], target: HackTarget, seen: ReadonlySet<string>, rng: Rng): void {
	const holders: readonly NodeKind[] = ['laptop', 'mail', 'room', 'server'];
	const files = target.files ?? [];
	if (target.practice) {
		files.forEach((f, i) => placeFor(['laptop'], machines, rng)?.files.push({ id: `mark:${i}`, name: f.name, size: between(2, 8, rng) }));
		return;
	}
	const authored = shuffled(files.map((f, i) => ({ id: `mark:${i}`, name: f.name })).filter((f) => !seen.has(f.id)), rng);
	const written = fresh(Object.keys(PAPERS), (p) => seen.has(`paper:${p}`), rng).map((p) => ({ id: `paper:${p}`, name: pick(PAPERS[p].names, rng) }));
	for (let n = weighted(PAPERS_FOUND, rng); n > 0; n--) {
		const file = authored.length > 0 && rng() < AUTHORED_CHANCE ? authored.pop()! : written.shift()!;
		placeFor(holders, machines, rng)?.files.push({ ...file, size: between(2, 8, rng) });
	}
	if (rng() < BULK_CHANCE) addBulk(MARK_BULK, machines, seen, rng);
}

/** How often a hack has a surprise in it, and an opened machine something to notice. */
const SURPRISE_CHANCE = 0.5;
const MOMENT_CHANCE = 0.55;

/** One thing you couldn't have known, now and then: a machine off the map, bait, somebody else in there, something left behind. */
function addSurprise(machines: Machine[], isMark: boolean, tier: Tier, rng: Rng): void {
	const inner = machines.filter((m) => m.parent !== null && m.kind !== 'bank' && m.kind !== 'token');
	const kind = pick(['hidden', 'hidden', 'intruder', 'kit', ...(tier > 1 ? ['bait'] : []), ...(isMark && tier > 1 ? ['tip'] : [])], rng);
	if (kind === 'hidden') {
		// What's on it is something that would have been elsewhere
		const secret = (f: NodeFile) => !f.id.startsWith('dump:');
		const from = pick(inner.filter((m) => m.files.some(secret)), rng) ?? pick(inner, rng);
		const found = machine('hidden', isMark ? 'server' : 'oldphone', pick(HIDDEN_LABELS[isMark ? 'mark' : 'person'], rng), from.id);
		machines.push({ ...found, hidden: true, files: from.files.splice(Math.max(0, from.files.findIndex(secret)), 1) });
	} else if (kind === 'intruder') pick(inner, rng).moment = pick(INTRUDERS, rng);
	else if (kind === 'kit') pick(inner, rng).files.push({ id: KIT.id, name: KIT.name, size: between(2, 4, rng) });
	else if (kind === 'bait') machines.push({ ...machine('bait', isMark ? 'server' : 'nas', pick(BAIT_LABELS, rng), pick(inner, rng).id), moment: BAIT });
	else {
		// Instead of the pile of data, which is worth about as much
		for (const m of machines) m.files = m.files.filter((f) => !f.id.startsWith('dump:'));
		pick(inner, rng).files.push({ id: TIP.id, name: TIP.name, size: between(2, 4, rng) });
	}
}

/** Where the columns of the map are, by how many there are, and the space above and below. */
const COLUMNS: Record<number, readonly number[]> = { 2: [16, 70], 3: [12, 48, 84], 4: [10, 36, 63, 89], 5: [8, 28, 49, 70, 90] };
const MAP_EDGE = 14;

/** Locks for this many machines: one of each family by turns, and within a family none twice before the others have been. */
function dealLocks(count: number, rng: Rng): LockKind[] {
	const left = LOCK_FAMILIES.map((): LockKind[] => []);
	const locks: LockKind[] = [];
	while (locks.length < count) {
		for (const i of shuffled([...left.keys()], rng)) {
			if (left[i].length === 0) left[i] = shuffled(LOCK_FAMILIES[i], rng);
			locks.push(left[i].pop()!);
		}
	}
	return locks.slice(0, count);
}

/** Lay the machines out from the edge inwards, and give each a lock. */
function layOut(machines: readonly Machine[], rng: Rng): Omit<HackNode, 'open' | 'host' | 'objective' | 'balance'>[] {
	const columns: Machine[][] = [machines.filter((m) => m.parent === null)];
	while (true) {
		const next = columns[columns.length - 1].flatMap((from) => machines.filter((m) => m.parent === from.id));
		if (next.length === 0) break;
		columns.push(next);
	}
	const xs = COLUMNS[columns.length] ?? columns.map((_, i) => 8 + (82 * i) / Math.max(1, columns.length - 1));
	const locks = dealLocks(machines.length, rng);
	return columns.flatMap((column, c) =>
		column.map(({ id, kind, label, files, moment, hidden }, i) => {
			return {
				id,
				kind,
				label,
				lock: locks.pop()!,
				x: xs[c],
				y: column.length === 1 ? 50 : MAP_EDGE + ((100 - 2 * MAP_EDGE) * i) / (column.length - 1),
				links: machines.filter((m) => m.parent === id).map((m) => m.id),
				files,
				moment,
				hidden
			};
		})
	);
}

/** Whose machines they are: `key` keeps what they own the same, `first` is what the labels call them. */
interface Owner {
	key: string;
	first: string;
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
	/** A mark's odd machines (hackMarks.ts). */
	rooms?: readonly string[];
	/** What keeps a person's gadgets theirs. */
	key?: string;
	/** What to call a person on their machines, when it isn't their first name. */
	first?: string;
	/** Files you've had already, from them or lately: others come first. */
	seen?: readonly string[];
	/** Your name, for someone who knows you: they may have a file on you. */
	you?: string | null;
	/** Whether a photo of them can turn up. */
	photo?: boolean;
	job: string | null;
	practice?: boolean;
	/** For someone the scanner couldn't name: what it calls them. */
	alias?: string | null;
	slip?: SlipId | null;
	openingId?: number | null;
}

/** Turn the network around so it starts at this machine: what led to it now hangs off it. */
function enterAt(machines: Machine[], id: string): void {
	let from: string | null = null;
	let at: string | null = id;
	while (at !== null) {
		const m: Machine = machines.find((x) => x.id === at)!;
		at = m.parent;
		m.parent = from;
		from = m.id;
	}
}

/** Connect to a target: its network, the locks still to be made, the trace set running. */
export function startHack(target: HackTarget, rig: Rig, rng: Rng = Math.random): HackState {
	const { tier, practice = false } = target;
	const isMark = target.files !== null;
	const first = target.first ?? (isMark ? 'Somebody' : target.name.split(/\s+/)[0]);
	const seen = new Set(target.seen);
	const machines = practice ? structuredClone([...PRACTICE_MACHINES]) : isMark ? markMachines(target.rooms ?? [], tier, rng) : personMachines({ key: target.key ?? target.name, first }, tier, rng);
	if (isMark) fillMark(machines, target, seen, rng);
	else fillPerson(machines, target, seen, rng);
	if (!practice && rng() < SURPRISE_CHANCE) addSurprise(machines, isMark, tier, rng);
	const slip = getSlip(target.slip);
	const entry = slip?.entry[isMark ? 'mark' : 'person']?.find((id) => machines.some((m) => m.id === id)) ?? null;
	if (entry) enterAt(machines, entry);
	for (const m of machines) {
		// A firewall isn't somebody's wifi
		const moments = MOMENTS[m.kind === 'router' && isMark && tier > 1 ? 'server' : m.kind];
		if (!m.moment && moments && rng() < MOMENT_CHANCE) m.moment = pick(moments, rng);
		if (m.moment) m.moment = { ...m.moment, text: m.moment.text.replaceAll('{who}', first) };
	}
	const plain = layOut(machines, rng);
	// Eight machines, eight locks
	if (practice) shuffled(Object.keys(LOCK_LABEL) as LockKind[], rng).forEach((lock, i) => { plain[i].lock = lock; });
	const subnet = `10.${between(2, 250, rng)}.${between(2, 250, rng)}`;
	// A contract's job is on a person's phone, or a mark's mail or records
	const jobAt = target.job === null ? null : target.files ? (tier === 1 ? 'records' : pick(['records', 'mail'], rng)) : 'phone';
	const nodes = plain.map((n, i) => ({
		...n,
		host: `${subnet}.${10 + i * 9 + between(0, 8, rng)}`,
		balance: n.kind === 'bank' ? target.balance : 0,
		objective: n.id === jobAt,
		open: n.id === entry
	}));
	const limitMs = practice ? PRACTICE_TRACE_MS : Math.round(traceMs(rig, tier) * (slip?.trace ?? 1));
	return {
		name: target.name,
		// Starting inside, you see whose it is at once
		alias: entry ? null : (target.alias ?? null),
		slip: slip?.id ?? null,
		entry,
		openingId: target.openingId ?? null,
		tier,
		practice,
		rig,
		limitMs,
		noise: 0,
		nodes,
		at: entry,
		lock: null,
		dogs: makeDogs(tier, practice ? TRACE_MS : limitMs, rng),
		loot: { money: 0, share: 0, files: [], leech: false, objective: false },
		wiped: false,
		job: target.job,
		attack: null,
		attacks: planAttacks(tier, nodes.length, practice, (items) => shuffled(items, rng), rng)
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
	| { do: 'route'; turns: number[] }
	| { do: 'echo'; pads: number[] }
	| { do: 'tread'; square: number }
	| { do: 'spin'; angle: number }
	/** Where in the stream the codes start; null when time ran out. */
	| { do: 'catch'; at: number | null }
	| { do: 'defend'; won: boolean }
	| { do: 'eject' }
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
		if (s.alias) {
			say(`${s.alias} belongs to ${s.name}.`, 'good');
			s.alias = null;
		}
		if (node.moment) {
			s.noise += node.moment.noise ?? 0;
			say(node.moment.text, (node.moment.noise ?? 0) > 0 ? 'bad' : (node.moment.noise ?? 0) < 0 ? 'good' : 'plain');
		}
		if (s.nodes.some((n) => n.hidden && node.links.includes(n.id))) say('Something that was not on the map just answered.', 'good');
		if (node.kind === 'cameras') {
			s.noise += NOISE.cameras;
			say('Feeds looped. Whoever is watching is watching yesterday.', 'good');
		}
		const open = s.nodes.filter((n) => n.open).length;
		const next = s.attacks.find((a) => a.open === open);
		if (next) {
			s.attacks = s.attacks.filter((a) => a !== next);
			// Practice is there to meet them
			const guard = s.practice ? null : s.rig.tools.includes('blackwall') ? 'Black Wall' : s.rig.tools.includes('doorman') && rng() < DOORMAN_STOPS ? 'Doorman' : null;
			if (guard) {
				say(`Somebody tried to get into your computer. The ${guard} said no.`, 'good');
				return;
			}
			s.attack = { kind: next.kind, at: elapsed, ms: ATTACKS[next.kind].ms[s.tier] };
			// One thing at a time: the watchdogs wait their turn
			const over = elapsed + s.attack.ms + DOG_AFTER_MS;
			for (const dog of s.dogs) if (!dog.killed && elapsed < dog.at + WATCHDOG_MS && dog.at < over) dog.at = over;
			say(`!! ${ATTACKS[next.kind].name.toUpperCase()}: somebody is in YOUR computer`, 'bad');
		}
	};
	/** It didn't work: they heard, and the lock starts over. */
	const spoiled = (noise: number, text: string) => {
		s.noise += noise;
		say(text, 'bad');
		relock();
	};
	/** They're out of your computer. Only as far as it can go, as with smoke. */
	const thrownOut = () => {
		const gain = s.rig.tools.includes('backfire') ? NOISE.backfired : NOISE.repelled;
		s.attack = null;
		s.noise -= Math.min(-gain, traceAt(s, elapsed));
	};
	const relock = () => {
		const node = s.nodes.find((n) => n.id === s.lock!.nodeId)!;
		s.lock = { nodeId: node.id, lock: makeLock(node.lock, s.tier, s.rig, rng) };
	};

	// Nobody answered it: they got what they came for
	if (s.attack && attackOver(s.attack, elapsed)) {
		s.attack = null;
		s.noise += NOISE.attacked;
	}
	if (s.attack && !['defend', 'eject', 'kill', 'smoke'].includes(step.do)) return { error: 'they are in your computer: throw them out first' };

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
			const opener = OPENERS.find((o) => s.rig.tools.includes(o.tool) && o.locks.includes(node.lock));
			if (opener) {
				say(`${node.host} ${opener.line}`);
				openNode(node.id);
				return done();
			}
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
		case 'route': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'circuit') return { error: 'no circuit here' };
			if (circuitSolved(lock, step.turns)) openNode(s.lock!.nodeId);
			else spoiled(NOISE.blown, 'Short circuit. The lights flickered in the whole building.');
			return done();
		}
		case 'echo': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'echo') return { error: 'nothing to play back' };
			const wanted = lock.rounds[lock.round];
			if (step.pads.length !== wanted.length || step.pads.some((pad, i) => pad !== wanted[i])) {
				s.noise += NOISE.wrongEcho;
				lock.rounds[lock.round] = echoOf(wanted.length, lock.size, rng);
				say('Wrong. It plays something else now.', 'bad');
			} else if (++lock.round >= lock.rounds.length) openNode(s.lock!.nodeId);
			return done();
		}
		case 'tread': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'tripwire') return { error: 'nothing to cross' };
			if (!canStep(tripwireView(lock), step.square)) return { error: 'too far to step' };
			stepOn(lock, step.square);
			if (lock.wires[step.square]) {
				const quiet = s.rig.tools.includes('shoes');
				if (!quiet) s.noise += NOISE.tripped;
				say(quiet ? 'Tripped a wire, in soft shoes. Nobody heard.' : 'Tripped a wire. They heard that.', quiet ? 'plain' : 'bad');
			} else if (crossed(lock)) openNode(s.lock!.nodeId);
			return done();
		}
		case 'spin': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'spin') return { error: 'nothing is spinning' };
			if (!inGap(lock.rings[lock.done], step.angle)) {
				s.noise += NOISE.missedGap;
				say('Missed the gap. It clanged.', 'bad');
			} else if (++lock.done >= lock.rings.length) openNode(s.lock!.nodeId);
			return done();
		}
		case 'catch': {
			const lock = s.lock?.lock;
			if (lock?.kind !== 'stream') return { error: 'no stream here' };
			const hit = step.at !== null && caught(lock, step.at);
			if (!hit) {
				s.noise += NOISE.lostStream;
				say(step.at === null ? 'It slid past you. They saw you looking.' : 'Wrong codes. They saw you grab them.', 'bad');
			} else if (lock.done + 1 >= lock.of) {
				openNode(s.lock!.nodeId);
				return done();
			}
			s.lock!.lock = makeStream(s.tier, s.rig, rng, lock.done + (hit ? 1 : 0));
			return done();
		}
		case 'defend': {
			if (!s.attack) return { error: 'nobody is in your computer' };
			if (step.won) {
				thrownOut();
				say('Thrown out. That bought you a little time.', 'good');
			} else {
				s.attack = null;
				s.noise += NOISE.attacked;
				say('They got your address off your own computer.', 'bad');
			}
			return done();
		}
		case 'eject':
			if (!s.attack) return { error: 'nobody is in your computer' };
			thrownOut();
			say('Ejected. They landed in somebody else\'s computer.', 'good');
			return done('eject');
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

/** `out`: the words crossed out for you (Process of Elimination); empty without it. */
export type LockView = BreachLock | (Omit<PasswordLock, 'answer'> & { out: string[] }) | SignalLock | CircuitLock | EchoView | TripwireView | SpinLock | StreamLock;

/** A lock without its answer. */
function lockView(lock: Lock, rig: Rig): LockView {
	switch (lock.kind) {
		case 'password': {
			const { kind, words, guesses, left } = lock;
			return { kind, words, guesses, left, out: rig.tools.includes('crib') ? ruledOut(lock) : [] };
		}
		case 'echo':
			return echoView(lock);
		case 'tripwire':
			return tripwireView(lock);
		default:
			return lock;
	}
}

export interface HackNodeView extends Omit<HackNode, 'files' | 'balance' | 'moment' | 'hidden'> {
	/** Whether you can go for it now; the rest are shapes in the dark. */
	near: boolean;
	files: (NodeFile & { taken: boolean })[];
	balance: number | null;
}
export interface HackView {
	name: string;
	slip: SlipId | null;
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
	/** Somebody in your computer. Who's still to come isn't told. */
	attack: Attack | null;
}

/** The hack without what you haven't found out: passwords, what's on closed machines, and machines off the map. */
export function hackView(s: HackState, elapsed: number): HackView {
	const near = reachable(s.nodes);
	const offMap = (n: HackNode) => !!n.hidden && !near.has(n.id);
	const lock = s.lock && { nodeId: s.lock.nodeId, lock: lockView(s.lock.lock, s.rig) };
	return {
		name: s.alias ?? s.name,
		slip: s.slip,
		tier: s.tier,
		practice: s.practice,
		power: s.rig.power,
		tools: s.rig.tools,
		limitMs: s.limitMs,
		noise: s.noise,
		dogs: s.dogs,
		elapsed,
		nodes: s.nodes.filter((n) => !offMap(n)).map((n) => ({
			id: n.id,
			kind: near.has(n.id) ? n.kind : 'server',
			label: near.has(n.id) ? n.label : 'Unknown',
			host: n.host,
			lock: n.lock,
			x: n.x,
			y: n.y,
			links: n.links.filter((id) => !s.nodes.some((to) => to.id === id && offMap(to))),
			open: n.open,
			objective: n.open && n.objective,
			near: near.has(n.id),
			files: n.open ? n.files.map((f) => ({ ...f, taken: s.loot.files.some((l) => l.id === f.id) })) : [],
			balance: n.open && n.kind === 'bank' ? n.balance : null
		})),
		at: s.at,
		lock,
		loot: s.loot,
		wiped: s.wiped,
		job: s.job,
		attack: s.attack
	};
}

// ── Targets ──

/** What a target is kept under, wherever one is stored. */
export const personKey = (characterId: number) => `c:${characterId}`;
export const markKey = (markId: string) => `m:${markId}`;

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
export function noticeChance(share: number, wiped: boolean, tools: readonly ToolId[], slip: SlipId | null = null): number {
	return Math.min(1, (NOTICE_BY_SHARE[share] ?? 0) * (wiped ? WIPED_NOTICE : 1) * (tools.includes('mole') ? MOLE_NOTICE : 1) * (getSlip(slip)?.notice ?? 1));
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

/** What the scanner calls someone it can't name. */
export function handsetName(gameId: number, characterId: number): string {
	return `handset-${Math.floor(seeded('handset', gameId, characterId)() * 0xffff).toString(16).padStart(4, '0')}`;
}
