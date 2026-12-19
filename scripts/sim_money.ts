/**
 * Simulates the casino games, the lottery and the market, to check the house
 * edges and price behaviour are sane. Run:
 *   npx esbuild scripts/sim_money.ts --bundle --platform=node --outfile=/tmp/sim_money.cjs && node /tmp/sim_money.cjs
 */
import {
	REEL_STOPS,
	slotMultiplier,
	symbolAtStop,
	rouletteWins,
	roulettePayout,
	ROULETTE_NUMBERS,
	handValue,
	isBlackjack,
	blackjackReturn,
	RANKS,
	SUITS,
	BLACKJACK_DECKS,
	DEALER_STANDS_ON,
	type Card,
	type BlackjackOutcome,
	type RouletteBet
} from '../src/lib/game/casino';
import { LOTTERY_PRIZES, LOTTERY_TICKET_PRICE, pickNumbers, countMatches, winningNumbers } from '../src/lib/game/lottery';
import { STOCKS, priceHistory, hourIndex } from '../src/lib/game/stocks';

const N = 2_000_000;
const rint = (n: number) => Math.floor(Math.random() * n);

// Slots: exact return by enumeration, then sampled
let exact = 0;
for (let a = 0; a < REEL_STOPS; a++)
	for (let b = 0; b < REEL_STOPS; b++)
		for (let c = 0; c < REEL_STOPS; c++) exact += slotMultiplier([symbolAtStop(a), symbolAtStop(b), symbolAtStop(c)]);
exact /= REEL_STOPS ** 3;
let back = 0;
for (let i = 0; i < N; i++) back += slotMultiplier([0, 1, 2].map(() => symbolAtStop(rint(REEL_STOPS))));
console.log(`Slots RTP exact ${(exact * 100).toFixed(2)}%, sampled ${((back / N) * 100).toFixed(2)}%`);

// Roulette
const bets: RouletteBet[] = [{ kind: 'red' }, { kind: 'odd' }, { kind: 'dozen', dozen: 2 }, { kind: 'number', number: 17 }];
for (const bet of bets) {
	let r = 0;
	for (let n = 0; n < ROULETTE_NUMBERS; n++) r += rouletteWins(bet, n) ? roulettePayout(bet) + 1 : 0;
	console.log(`Roulette ${JSON.stringify(bet)} RTP ${((r / ROULETTE_NUMBERS) * 100).toFixed(2)}%`);
}

// Blackjack with a simple strategy (no split)
function shoe(): Card[] {
	const s: Card[] = [];
	for (let d = 0; d < BLACKJACK_DECKS; d++) for (const su of SUITS) for (const r of RANKS) s.push(`${r}${su}`);
	for (let i = s.length - 1; i > 0; i--) {
		const j = rint(i + 1);
		[s[i], s[j]] = [s[j], s[i]];
	}
	return s;
}
let staked = 0;
let returned = 0;
const HANDS = 300_000;
for (let h = 0; h < HANDS; h++) {
	const s = shoe();
	const p = [s.pop()!, s.pop()!];
	const d = [s.pop()!, s.pop()!];
	let stake = 1;
	let outcome: BlackjackOutcome;
	const up = handValue([d[0]]).total;
	if (isBlackjack(p) || isBlackjack(d)) outcome = isBlackjack(p) ? (isBlackjack(d) ? 'push' : 'blackjack') : 'dealer_blackjack';
	else {
		const t0 = handValue(p).total;
		if (t0 === 11 || (t0 === 10 && up < 10)) {
			stake = 2;
			p.push(s.pop()!);
		} else {
			for (;;) {
				const v = handValue(p);
				const target = up >= 7 || up === 11 ? 17 : 12;
				if (v.total < target || (v.soft && v.total < 18)) p.push(s.pop()!);
				else break;
			}
		}
		if (handValue(p).total > 21) outcome = 'bust';
		else {
			while (handValue(d).total < DEALER_STANDS_ON) d.push(s.pop()!);
			const m = handValue(p).total;
			const t = handValue(d).total;
			outcome = t > 21 || m > t ? 'win' : m === t ? 'push' : 'lose';
		}
	}
	staked += stake;
	returned += blackjackReturn(outcome, stake);
}
console.log(`Blackjack RTP (simple strategy, no split) ${((returned / staked) * 100).toFixed(2)}%`);

// Lottery: exact expected return, and a sampled check against the seeded draws
const C = (n: number, k: number) => {
	let r = 1;
	for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
	return r;
};
let ev = 0;
for (const [m, prize] of Object.entries(LOTTERY_PRIZES)) ev += ((C(6, +m) * C(34, 6 - +m)) / C(40, 6)) * prize;
console.log(
	`Lottery: $${ev.toFixed(3)} back per $${LOTTERY_TICKET_PRICE} ticket (${((ev / LOTTERY_TICKET_PRICE) * 100).toFixed(1)}%), jackpot 1 in ${C(40, 6).toLocaleString()}`
);
let lot = 0;
let lotNoJackpot = 0;
const T = 300_000;
for (let i = 0; i < T; i++) {
	const m = countMatches(pickNumbers(Math.random), winningNumbers(1, 7 + 7 * (i % 50)));
	lot += LOTTERY_PRIZES[m] ?? 0;
	if (m < 6) lotNoJackpot += LOTTERY_PRIZES[m] ?? 0;
}
console.log(`  sampled: $${(lot / T).toFixed(3)} per ticket ($${(lotNoJackpot / T).toFixed(3)} without jackpots)`);

// Market: where prices end up across many lives
for (const stock of STOCKS) {
	for (const weeks of [4, 12]) {
		const h = hourIndex(1 + 7 * weeks, 0);
		const ratios: number[] = [];
		for (let g = 1; g <= 300; g++) ratios.push(priceHistory(g, stock, h).prices[h] / stock.startPrice);
		ratios.sort((a, b) => a - b);
		const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
		console.log(
			`${stock.ticker} after ${weeks}w: mean ×${mean.toFixed(2)}, median ×${ratios[150].toFixed(2)}, 5% ×${ratios[15].toFixed(2)}, 95% ×${ratios[284].toFixed(2)}`
		);
	}
}
