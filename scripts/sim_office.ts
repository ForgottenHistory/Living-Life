/**
 * Simulates pitches and trays at the office, to check that a prepared pitch
 * that reads the room mostly lands, that guessing mostly doesn't, and that
 * trays are fair (about half the claims should pass). Run:
 *   npx esbuild scripts/sim_office.ts --bundle --platform=node --outfile=/tmp/sim_office.cjs && node /tmp/sim_office.cjs
 */
import { APPROACHES, clientKey, newProject, projectNeed, projectWork, sayInMeeting, startMeeting, tasteOf, type Approach, type Known, type Meeting } from '../src/lib/game/office';
import { dealTray, isFaulty, rulesFor } from '../src/lib/game/officePapers';

const N = 5000;
const rng = Math.random;
type Player = (m: Meeting, known: Known, game: number) => Approach;

const ids = APPROACHES.map((a) => a.id);
const guess: Player = () => ids[Math.floor(rng() * ids.length)];
/** Answers what's being asked, never the same twice running. */
const listener: Player = (m) => {
	const asked = APPROACHES.find((a) => a.asks.includes(m.ask))!.id;
	return asked === m.lastApproach ? ids.filter((i) => i !== asked)[Math.floor(rng() * 4)] : asked;
};
/** Also uses what they know of the room. */
const reader: Player = (m, known) => {
	const asked = APPROACHES.find((a) => a.asks.includes(m.ask))!.id;
	let best = ids[0], top = -Infinity;
	for (const id of ids) {
		let v = id === asked ? 14 : 0;
		m.seats.forEach((s, i) => {
			if (s.support >= 62) return;
			const k = known[s.key] ?? {};
			const w = i === m.asker ? 1.7 : 1;
			if (k.loves === id) v += 15 * w;
			if (k.hates === id) v -= 11 * w;
		});
		if (id === m.lastApproach) v = v * 0.3 - 4;
		if (v > top) { top = v; best = id; }
	}
	return best;
};

function run(player: Player, prep: number, team: number, level: number, knows: boolean) {
	const votes = [0, 0, 0, 0];
	for (let i = 0; i < N; i++) {
		const project = { ...newProject(0, 1, [], rng), done: (projectNeed(0) * prep) / 100 };
		let m = startMeeting(i, project, team, rng);
		let known: Known = {};
		if (knows) for (const s of m.seats) known[s.key] = tasteOf(i, s.key);
		while (m.votes === null) {
			const r = sayInMeeting(i, m, player(m, known, i), level, rng);
			for (const [k, v] of Object.entries(r.learned)) known[k] = { ...known[k], ...v };
			m = r.meeting;
		}
		votes[m.votes]++;
	}
	return votes.map((v) => `${Math.round((v / N) * 100)}%`.padStart(5)).join('');
}

console.log('votes for:'.padEnd(44), '    0    1    2    3');
for (const [prep, team, level] of [[0, 30, 0], [50, 30, 0], [100, 30, 0], [100, 60, 3], [100, 80, 6]])
	for (const [name, p, k] of [['guessing', guess, false], ['listening', listener, false], ['listening + learning', reader, false], ['knows the room', reader, true]] as const)
		console.log(`prep ${prep} team ${team} level ${level}  ${name}`.padEnd(44), run(p, prep, team, level, k));

console.log(`\nHours on a project: L0 at 80 focus ${(projectNeed(0) / projectWork(0, 80)).toFixed(1)}, rank 2 L4 ${(projectNeed(2) / projectWork(4, 80)).toFixed(1)}, rank 5 L8 ${(projectNeed(5) / projectWork(8, 80)).toFixed(1)}`);

for (const rank of [0, 2, 5]) {
	let faulty = 0, odd = 0, bribes = 0, n = 0;
	for (let g = 0; g < 500; g++) {
		const rules = rulesFor(g, 1 + (g % 5), rank);
		for (const p of dealTray(rules, rank, rng)) {
			n++;
			if (isFaulty(p, rules)) faulty++;
			if (p.bribe) bribes++;
			if (p.amount <= 0 || (p.receipt !== null && p.receipt <= 0)) odd++;
		}
	}
	console.log(`rank ${rank}: ${Math.round((faulty / n) * 100)}% to refuse, ${((bribes / n) * 100).toFixed(1)}% with cash, ${odd} impossible`);
}
