/**
 * What following Undertow's pump groups (`src/lib/game/pumpGroups.ts`) pays:
 * buying when they say up, selling when they say dump, by how often you look.
 *
 *   npx esbuild scripts/sim_pumps.ts --bundle --platform=node --outfile=/tmp/sim_pumps.cjs && node /tmp/sim_pumps.cjs
 */
import { buyQuote, coinAt, mcapAt, sellQuote } from '../src/lib/game/memecoins';
import { PUMP_GROUPS, pumpOf, type Pump } from '../src/lib/game/pumpGroups';

const LIVES = 60;
const DAYS = 14;
const SLOTS = DAYS * 96;
const LOOK_EVERY = [15, 60, 240];
const STAKES = [100, 1000, 5000];

/** What a dollar comes back as, or null if you never saw the call in time. */
function play(gameId: number, { coin, at, dumpAt }: Pump, every: number, stake: number): number | null {
	const seen = (t: number) => Math.ceil(t / every) * every;
	const buyAt = seen(at);
	if (buyAt >= dumpAt) return null;
	const { tokens } = buyQuote(mcapAt(gameId, coin, buyAt)!, stake);
	return sellQuote(mcapAt(gameId, coin, seen(dumpAt))!, tokens).dollars / stake;
}

for (const group of PUMP_GROUPS) {
	const pumps: [number, Pump][] = [];
	for (let life = 1; life <= LIVES; life++)
		for (let id = 0; id < SLOTS; id++) {
			const coin = coinAt(life, id);
			const pump = coin && pumpOf(life, group, coin);
			if (pump) pumps.push([life, pump]);
		}
	const real = pumps.filter(([, p]) => p.coin.fate === 'pump').length / pumps.length;
	console.log(`\n${group.name}: ${(pumps.length / LIVES / DAYS).toFixed(1)} a day, ${Math.round(real * 100)}% real`);
	for (const every of LOOK_EVERY) {
		const cells = STAKES.map((stake) => {
			const back = pumps.map(([life, p]) => play(life, p, every, stake)).filter((b) => b !== null);
			const mean = back.reduce((sum, b) => sum + b, 0) / back.length - 1;
			const ahead = back.filter((b) => b > 1).length / back.length;
			return `$${stake}: ${(mean * 100).toFixed(0)}% (ahead ${Math.round(ahead * 100)}%, $${((mean * stake * back.length) / LIVES / DAYS).toFixed(0)}/day)`;
		});
		console.log(`  look every ${every} min  ${cells.join('  ')}`);
	}
}
