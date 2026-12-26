/**
 * Checks Blackout's locks and money: that every lock can be solved, how often
 * a sensible guesser gets the password, how many tripwires a careful player
 * touches, how often they hit back, how long a trace lasts on each rig,
 * what a hack pays against the chance it's noticed, and how different the
 * hacks are from each other. Run:
 *   npx esbuild scripts/sim_hacks.ts --bundle --platform=node --outfile=/tmp/sim_hacks.cjs && node /tmp/sim_hacks.cjs
 */
import { circuitSolved, canStep, crossed, makeCircuit, makeTripwire, stepOn, tripwireView, around, type CircuitLock } from '../src/lib/game/hackLocks';
import { MARKS } from '../src/lib/game/hackMarks';
import { FILE_VALUE, SIPHON_SHARES, accountBalance, breachSolved, canPick, hackStep, hackView, lettersFit, noticeChance, personTier, startHack, traceMs, type BreachLock, type Cell, type HackState, type HackStep, type LockView, type PasswordLock, type Rig, type Tier } from '../src/lib/game/hacking';

const N = 400;
const TIERS: Tier[] = [1, 2, 3];
const rig = (power: number, level: number, tools: Rig['tools'] = []): Rig => ({ power, level, tools, heat: 0 });

/** Some way through the grid, or null. */
function solve(lock: BreachLock, path: Cell[] = []): Cell[] | null {
	if (breachSolved(lock, path)) return path;
	if (path.length >= lock.buffer) return null;
	for (let r = 0; r < lock.grid.length; r++)
		for (let c = 0; c < lock.grid.length; c++)
			if (canPick(path, [r, c])) {
				const found = solve(lock, [...path, [r, c]]);
				if (found) return found;
			}
	return null;
}
/** Guesses a word that still fits everything so far. */
function guess(lock: PasswordLock): string {
	const fits = lock.words.filter((w) => !lock.guesses.some((g) => g.word === w) && lock.guesses.every((g) => lettersFit(w, g.word) === g.hits));
	return fits[Math.floor(Math.random() * fits.length)];
}

/** How often a password opens: reasoning, or picking any word that isn't crossed out. */
function passwords(tier: Tier, tools: Rig['tools'], careless: boolean): string {
	let opened = 0;
	let guesses = 0;
	for (let i = 0; i < N; i++) {
		let s: HackState = startHack({ name: 'Test', tier, balance: 1000, files: null, job: null }, rig(3, 5, tools));
		s.nodes.find((n) => n.id === 'router')!.lock = 'password';
		const step = (what: HackStep) => {
			const result = hackStep(s, what, 0);
			if ('error' in result) throw new Error(result.error);
			s = result.state;
		};
		step({ do: 'connect', node: 'router' });
		const first = s.lock?.lock as PasswordLock | undefined;
		for (let t = 0; t < (first?.left ?? 0) && s.at !== 'router'; t++) {
			const seen = hackView(s, 0).lock!.lock as Extract<LockView, { kind: 'password' }>;
			const open = seen.words.filter((w) => !seen.out.includes(w) && !seen.guesses.some((g) => g.word === w));
			step({ do: 'guess', word: careless ? open[Math.floor(Math.random() * open.length)] : guess(s.lock!.lock as PasswordLock) });
			guesses++;
		}
		if (s.at === 'router') opened++;
	}
	return `${Math.round((opened / N) * 100)}% in ${(guesses / N).toFixed(1)} guesses`;
}
console.log('Passwords at level 5, clicking without thinking / reasoning');
for (const tools of [[], ['crib'], ['keylogger'], ['crib', 'keylogger'], ['passkey']] as Rig['tools'][])
	console.log((tools.join('+') || 'nothing').padEnd(16), TIERS.map((tier) => `${tier}: ${passwords(tier, tools, true)} / ${passwords(tier, tools, false)}`).join('   '));

console.log('\ntier  grids solvable  password by reasoning  trace (s) by power 1/2/3 at level 0, and power 3 level 10 with mesh');
for (const tier of TIERS) {
	let solvable = 0, grids = 0, opened = 0, words = 0;
	for (let i = 0; i < N; i++) {
		let s: HackState = startHack({ name: 'Test', tier, balance: 1000, files: null, job: null }, rig(tier, tier * 2));
		const go = (node: string) => {
			const result = hackStep(s, { do: 'connect', node }, 0);
			if ('error' in result) throw new Error(result.error);
			s = result.state;
		};
		// The edge and the laptop, with the locks this checks
		s.nodes.find((n) => n.id === 'router')!.lock = 'breach';
		s.nodes.find((n) => n.id === 'laptop')!.lock = 'password';
		go('router');
		grids++;
		const path = solve(s.lock!.lock as BreachLock);
		if (!path) continue;
		solvable++;
		const breached = hackStep(s, { do: 'breach', path }, 0);
		if ('error' in breached) throw new Error(breached.error);
		s = breached.state;
		go('laptop');
		words++;
		const tries = (s.lock!.lock as PasswordLock).left;
		for (let t = 0; t < tries; t++) {
			const result = hackStep(s, { do: 'guess', word: guess(s.lock!.lock as PasswordLock) }, 0);
			if ('error' in result) throw new Error(result.error);
			s = result.state;
			if (s.at === 'laptop') { opened++; break; }
		}
	}
	console.log(tier, `${((solvable / grids) * 100).toFixed(1)}%`.padStart(14), `${((opened / words) * 100).toFixed(0)}%`.padStart(16), ' '.repeat(12), [1, 2, 3].map((p) => Math.round(traceMs(rig(p, 0), tier) / 1000)).join(' / '), ' ', Math.round(traceMs(rig(3, 10, ['mesh']), tier) / 1000));
}

/** Some way to turn the pieces so the power gets across, or null: walk from piece to piece, entering from a side. */
function route(lock: CircuitLock): number[] | null {
	const { cols, rows, tiles } = lock;
	const sides = (tile: number, t: number) => { let v = tile; for (let i = 0; i < t; i++) v = ((v << 1) & 15) | (v >> 3); return v; };
	const been = new Set<number>();
	const turns: number[] = tiles.map(() => 0);
	const walk = (i: number, enter: number): boolean => {
		been.add(i);
		for (let t = 0; t < 4; t++) {
			const open = sides(tiles[i], t);
			if (!(open & (1 << enter))) continue;
			turns[i] = t;
			if (i === lock.to * cols + cols - 1 && open & 2) return true;
			for (let side = 0; side < 4; side++) {
				if (side === enter || !(open & (1 << side))) continue;
				const [c, r] = [(i % cols) + [0, 1, 0, -1][side], Math.floor(i / cols) + [-1, 0, 1, 0][side]];
				if (c < 0 || r < 0 || c >= cols || r >= rows || been.has(r * cols + c)) continue;
				if (walk(r * cols + c, (side + 2) % 4)) return true;
			}
		}
		been.delete(i);
		return false;
	};
	return walk(lock.from * cols, 3) ? turns : null;
}
/** How many wires someone touches who works out what they can and otherwise takes the safest-looking step. */
function tread(tier: Tier, tools: Rig['tools']): { hits: number; steps: number } {
	const lock = makeTripwire(tier, rig(tier, 0, tools), Math.random);
	let hits = 0, steps = 0;
	while (!crossed(lock)) {
		const view = tripwireView(lock);
		const sure = new Set<number>(), safe = new Set<number>();
		for (let again = true; again; ) {
			again = false;
			view.squares.forEach((n, i) => {
				if (typeof n !== 'number') return;
				const near = around(lock, i);
				const wires = near.filter((x) => view.squares[x] === 'wire' || sure.has(x)).length;
				const open = near.filter((x) => view.squares[x] === null && !sure.has(x) && !safe.has(x));
				if (open.length === 0) return;
				if (wires === n) open.forEach((x) => ((again = true), safe.add(x)));
				else if (n - wires === open.length) open.forEach((x) => ((again = true), sure.add(x)));
			});
		}
		const risk = (i: number) => safe.has(i) ? 0 : Math.max(...around(lock, i).filter((x) => typeof view.squares[x] === 'number').map((x) => {
			const near = around(lock, x);
			return ((view.squares[x] as number) - near.filter((y) => view.squares[y] === 'wire' || sure.has(y)).length) / near.filter((y) => view.squares[y] === null && !sure.has(y) && !safe.has(y)).length;
		}));
		const steppable = view.squares.map((_, i) => i).filter((i) => canStep(view, i) && !sure.has(i));
		const next = (steppable.length ? steppable : view.squares.map((_, i) => i).filter((i) => canStep(view, i))).sort((a, b) => risk(a) - risk(b) || (b % lock.cols) - (a % lock.cols))[0];
		stepOn(lock, next);
		steps++;
		if (lock.wires[next]) hits++;
	}
	return { hits, steps };
}
console.log('\ntier  circuits solvable (pieces to turn)  tripwires touched, steps (nothing / Process of Elimination)  hit back in a hack');
for (const tier of TIERS) {
	let ok = 0, pieces = 0, attacks = 0;
	for (let i = 0; i < N; i++) {
		const lock = makeCircuit(tier, rig(tier, 0), Math.random);
		const turns = route(lock);
		if (turns && circuitSolved(lock, turns)) ok++;
		pieces += turns?.filter((t) => t > 0).length ?? 0;
		attacks += startHack({ name: 'Test', tier, balance: 1000, files: null, job: null }, rig(tier, 0)).attacks.length;
	}
	const walked = ([[], ['crib']] as Rig['tools'][]).map((tools) => {
		const all = Array.from({ length: N }, () => tread(tier, tools));
		return `${(all.reduce((n, w) => n + w.hits, 0) / N).toFixed(2)}, ${(all.reduce((n, w) => n + w.steps, 0) / N).toFixed(1)}`;
	});
	console.log(tier, `${((ok / N) * 100).toFixed(1)}% (${(pieces / N).toFixed(1)})`.padStart(16), walked.join(' / ').padStart(30), (attacks / N).toFixed(2).padStart(18));
}

console.log('\nWhat a person has (average by tier), and people per tier');
for (const tier of TIERS) {
	const all = Array.from({ length: 3000 }, (_, i) => i).filter((i) => personTier(1, i) === tier);
	const avg = all.reduce((sum, i) => sum + accountBalance(1, `c:${i}`, tier, 8, false), 0) / all.length;
	console.log(tier, `${Math.round((all.length / 3000) * 100)}%`, `$${Math.round(avg)}`, SIPHON_SHARES.map((share) => `${share}%: $${Math.round((avg * share) / 100)} at ${Math.round(noticeChance(share, false, []) * 100)}%`).join('   '));
}

console.log('\nWhat the files of one hack fetch on Undertow (average), and how samey ten in a row are');
const middle = ([min, max]: readonly [number, number]) => (min + max) / 2;
for (const what of ['person', 'mark'] as const) {
	for (const tier of TIERS) {
		let value = 0, files = 0, machines = 0, column = 0;
		const kinds = new Set<string>();
		const networks = new Set<string>();
		let seen: string[] = [];
		for (let i = 0; i < N; i++) {
			const marks = MARKS.filter((m) => m.tier === tier);
			const mark = marks[i % marks.length];
			const s = startHack({ name: 'Test Person', key: String(i % 20), tier, balance: 1000, job: null, seen, you: 'you', ...(what === 'mark' ? { files: mark.files, rooms: mark.rooms } : { files: null }) }, rig(tier, 0));
			const found = s.nodes.flatMap((n) => n.files.map((f) => f.id));
			for (const id of found) {
				if (id === 'kit' || id === 'tip') continue;
				value += middle(FILE_VALUE[id.startsWith('dump') ? 'dump' : what === 'mark' ? 'paper' : 'secret'][tier]);
			}
			files += found.length;
			machines += s.nodes.length;
			column = Math.max(column, ...s.nodes.map((n) => s.nodes.filter((o) => o.x === n.x).length));
			if (i < 10) {
				found.forEach((id) => kinds.add(id));
				networks.add(s.nodes.map((n) => `${n.id}:${n.links}`).join());
			}
			seen = [...found, ...seen].slice(0, 8);
		}
		console.log(what.padEnd(6), tier, `$${Math.round(value / N)}`.padStart(5), `${(files / N).toFixed(1)} files, ${(machines / N).toFixed(1)} machines, at most ${column} above each other; ten hacks: ${kinds.size} kinds of file, ${networks.size} networks`);
	}
}
