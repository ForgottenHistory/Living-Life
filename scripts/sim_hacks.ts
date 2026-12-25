/**
 * Checks Blackout's locks and money: that every grid can be solved, how often
 * a sensible guesser gets the password, how long a trace lasts on each rig,
 * what a hack pays against the chance it's noticed, and how different the
 * hacks are from each other. Run:
 *   npx esbuild scripts/sim_hacks.ts --bundle --platform=node --outfile=/tmp/sim_hacks.cjs && node /tmp/sim_hacks.cjs
 */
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
	console.log(tier, `${((solvable / grids) * 100).toFixed(1)}%`.padStart(14), `${((opened / words) * 100).toFixed(0)}%`.padStart(16), ' '.repeat(12), [1, 2, 3].map((p) => Math.round(traceMs(rig(p, 0)) / 1000)).join(' / '), ' ', Math.round(traceMs(rig(3, 10, ['mesh'])) / 1000));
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
