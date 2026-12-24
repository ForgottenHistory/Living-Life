/**
 * Simulates the fight club's ladder, to check that untrained you loses, that
 * training to an opponent's level makes it a fight, and that the book's odds
 * are near the truth. Run:
 *   npx esbuild scripts/sim_fights.ts --bundle --platform=node --outfile=/tmp/sim_fights.cjs && node /tmp/sim_fights.cjs
 */
import { LADDER, MOVES, bookChance, bookOdds, exchange, startFight, type Build, type Fighter, type FightState, type Move } from '../src/lib/game/fightclub';

const N = 6000;
const rng = Math.random;

type Player = (s: FightState) => Move;
/** Mashes buttons. */
const random: Player = () => MOVES[Math.floor(rng() * MOVES.length)].id;
/** Always swings. */
const swinger: Player = () => 'swing';
const jabber: Player = () => 'jab';
/** Answers the tell, and breathes when blown. */
const reader: Player = (s) => {
	if (s.you.wind < 14) return s.tell.move === 'swing' ? 'slip' : 'guard';
	return ({ jab: 'swing', swing: 'slip', slip: 'jab', guard: 'guard' } as const)[s.tell.move];
};

function run(build: Build, f: Fighter, play: Player, condition = 1) {
	let wins = 0, length = 0, kos = 0, left = 0;
	for (let i = 0; i < N; i++) {
		let s = startFight(build, f, condition, 1, rng);
		while (!s.result) s = exchange(s, play(s), f, rng);
		if (s.result.won) { wins++; left += s.you.health / s.you.maxHealth; }
		length += s.log.length;
		if (s.result.by === 'knockout') kos++;
	}
	return { win: wins / N, length: length / N, ko: kos / N, left: left / Math.max(1, wins) };
}
const pc = (n: number) => `${Math.round(n * 100)}%`.padStart(4);
const flat = (n: number): Build => ({ strength: n, fitness: n, fighting: n });

console.log('Your level in all three →  win chance answering the tell (book in brackets)');
console.log(' '.repeat(28), [0, 2, 4, 6, 8, 10].map((l) => `L${l}`.padStart(12)).join(''));
for (const f of LADDER) {
	console.log(f.id.padEnd(28), [0, 2, 4, 6, 8, 10].map((l) => `${pc(run(flat(l), f, reader).win)} (${pc(bookChance(flat(l), f.build, 1))})`.padStart(12)).join(''));
}
console.log('\nAt their level: reader / random / swinger / jabber, length, knockouts, health left, odds');
for (const f of LADDER) {
	const r = run(f.build, f, reader);
	console.log(f.id.padEnd(12), pc(r.win), pc(run(f.build, f, random).win), pc(run(f.build, f, swinger).win), pc(run(f.build, f, jabber).win), r.length.toFixed(1), pc(r.ko), pc(r.left), bookOdds(bookChance(f.build, f.build, 1)));
}
console.log('\nHalf bruised at their level:', LADDER.map((f) => pc(run(f.build, f, reader, 0.7).win)).join(' '));
