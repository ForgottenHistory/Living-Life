/**
 * Checks Middleman's money: what four kinds of player make in a shop, over
 * many lives. Run:
 *   npx esbuild scripts/sim_dropship.ts --bundle --platform=node --outfile=/tmp/sim_dropship.cjs && node /tmp/sim_dropship.cjs
 *
 * - careless: puts up whatever's wanted, one ad for each, never looks again
 * - learner: starts knowing nothing. Tries products cheaply, reads the comments
 *   under each ad, drops what loses, renews ads and spends more on what works
 * - expert: the learner, but knows this life's audiences and angles already
 * - oracle: knows everything (the ceiling)
 */
import {
	ANGLES, COPYCAT_DAYS, PAYOUT_DAYS, PRODUCTS, RATING_START, REVIEW_CHANCE, SHOP_FEE, SUPPLIERS,
	angleFit, audienceFit, expectedDay, expectedStars, knackOf, qualityOf, returnRate, rollAd, rollOrders, rollShare, rollStars, seizeChance, trendOf, unitCost, withReview,
	type Ad, type Product, type Supplier, type SupplierId
} from '../src/lib/game/dropship';

const LIVES = 300;
const DAYS = 56;
type Player = 'careless' | 'learner' | 'expert' | 'oracle';
const SKILLS = { new: null, good: JSON.stringify({ creativity: 60 * 15 }) };
const rand = Math.random;
const one = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];

interface Up { product: Product; price: number; ad: Ad; budget: number; tries: number; log: { units: number; profit: number }[] }

function run(player: Player, supplierId: SupplierId, life: number, skills: string | null) {
	const supplier: Supplier = SUPPLIERS.find((s) => s.id === supplierId)!;
	const sells = PRODUCTS.filter((p) => p.from.includes(supplierId));
	const best = <T>(items: readonly T[], score: (t: T) => number) => items.reduce((a, b) => (score(b) > score(a) ? b : a));
	const learnt = new Set<string>();
	const makeAd = (p: Product, day: number): Ad => {
		const knows = player === 'expert' || player === 'oracle';
		if (player === 'careless') return { audience: one(p.audiences), angle: one(ANGLES).id, quality: rollAd(skills, rand), day };
		if (!knows) {
			const audience = best(p.audiences, (a) => (learnt.has(`${p.id}:${a}`) ? audienceFit(life, p, a) : 0.75) + rand() * 0.01);
			const angle = best(ANGLES, (a) => (learnt.has(`${audience}:${a.id}`) ? angleFit(life, audience, a.id) : 0.95) + rand() * 0.01).id;
			return { audience, angle, quality: rollAd(skills, rand), day };
		}
		const audience = best(p.audiences, (a) => audienceFit(life, p, a));
		const angle = best(ANGLES, (a) => angleFit(life, audience, a.id)).id;
		return { audience, angle, quality: rollAd(skills, rand), day };
	};
	const priceOf = (p: Product) => Math.round(player === 'careless' ? p.worth : Math.max(p.worth * 0.8, unitCost(p, supplier) / (1 - SHOP_FEE) + p.worth / 2.2));
	let shop = { rating: RATING_START, reviews: 0 };
	let ups: Up[] = [];
	const sold: Record<string, number[]> = {};
	const dead = new Map<string, number>();
	let profit = 0, low = 0, cash = 0, hours = 0, seized = 0, frozen = 0, late = 0;
	const held: { day: number; amount: number }[] = [];
	const slots = 3;
	for (let day = 1; day <= DAYS; day++) {
		while (ups.length < (player === 'careless' ? 3 : slots) && (player !== 'careless' || day === 1)) {
			const free = sells.filter((p) => !ups.some((u) => u.product === p) && (dead.get(p.id) ?? 0) <= day);
			if (free.length === 0) break;
			const product = player === 'oracle' ? best(free, (p) => knackOf(life, p) * trendOf(life, p, day + 2)) : best(free, (p) => trendOf(life, p, day + 2) + rand() * 0.8);
			ups.push({ product, price: priceOf(product), ad: makeAd(product, day), budget: player === 'oracle' ? 25 : 10, tries: 1, log: [] });
			hours += 1.75;
		}
		if (day >= frozen) for (const up of ups) {
			const mine = (sold[up.product.id] ??= []);
			const recent = mine.slice(-COPYCAT_DAYS).reduce((a, b) => a + b, 0);
			const mean = expectedDay({ gameId: life, day, product: up.product, supplier, price: up.price, ad: up.ad, budget: up.budget, recentSales: recent, rating: shop.rating, listings: ups.length, followers: 100 });
			const units = rollOrders(mean.orders, rand);
			const quality = qualityOf(life, up.product, supplier);
			const back = rollShare(units, returnRate(quality), rand);
			const takings = (units - back) * up.price * (1 - SHOP_FEE);
			const out = units * unitCost(up.product, supplier) + up.budget;
			mine.push(units);
			up.log.push({ units, profit: takings - out });
			profit += takings - out;
			if (day > DAYS - 28) late += takings - out;
			cash -= out;
			held.push({ day: day + PAYOUT_DAYS, amount: takings });
			for (let i = rollShare(units, REVIEW_CHANCE, rand); i > 0; i--) shop = withReview(shop, rollStars(expectedStars(up.price, up.product, supplier, quality), rand));
			if (supplier.shady && rand() < seizeChance(units * supplier.shady.heat)) {
				seized++;
				const lost = held.filter((h) => h.day > day).reduce((s, h) => s + h.amount, 0);
				held.splice(0, held.length, ...held.filter((h) => h.day <= day));
				profit -= lost;
				if (day > DAYS - 28) late -= lost;
				frozen = day + 4;
			}
		}
		for (const h of held.filter((h) => h.day === day)) cash += h.amount;
		low = Math.min(low, cash);
		if (player === 'careless') continue;
		ups = ups.filter((up) => {
			if (day - up.ad.day < 3) return true;
			learnt.add(`${up.product.id}:${up.ad.audience}`).add(`${up.ad.audience}:${up.ad.angle}`);
			const wrong = player === 'learner' && (audienceFit(life, up.product, up.ad.audience) < 1 || angleFit(life, up.ad.audience, up.ad.angle) < 0.5);
			const last = up.log.slice(-4);
			const made = last.reduce((s, l) => s + l.profit, 0);
			if (made < 0) {
				if (wrong && up.tries < 3) {
					up.tries++;
					up.ad = makeAd(up.product, day + 1);
					hours += 1;
					return true;
				}
				dead.set(up.product.id, day + 14);
				return false;
			}
			if (made > up.budget * 2 && up.budget < 60) up.budget = up.budget === 10 ? 25 : 60;
			if (day - up.ad.day >= 5) {
				up.ad = makeAd(up.product, day + 1);
				hours += 1;
			}
			return true;
		});
	}
	return { profit, late, low, hours, rating: shop.rating, seized };
}

for (const [label, supplierIds, skills] of [
	['No Creativity', ['crane', 'harbour'], SKILLS.new],
	['Creativity 5', ['crane', 'harbour', 'nordlund', 'no_return', 'night_shift', 'finders'], SKILLS.good]
] as const) {
	console.log(`\n${label}`);
	for (const supplierId of supplierIds) {
		for (const player of ['careless', 'learner', 'expert', 'oracle'] as const) {
			const all = Array.from({ length: LIVES }, (_, i) => run(player, supplierId, i + 1, skills));
			const mean = (f: (r: (typeof all)[number]) => number) => all.reduce((s, r) => s + f(r), 0) / all.length;
			const sorted = all.map((r) => r.profit / DAYS).sort((a, b) => a - b);
			console.log(
				`  ${supplierId.padEnd(12)} ${player.padEnd(9)} $${mean((r) => r.profit / DAYS).toFixed(0).padStart(4)}/day (last month $${mean((r) => r.late / 28).toFixed(0)}, worst tenth $${sorted[Math.floor(LIVES / 10)].toFixed(0)}, best tenth $${sorted[Math.floor(LIVES * 0.9)].toFixed(0)}), ` +
				`${((all.filter((r) => r.profit > 0).length / LIVES) * 100).toFixed(0)}% make money, ${mean((r) => r.hours / DAYS).toFixed(1)} h/day, needs $${(-mean((r) => r.low)).toFixed(0)} up front, ${mean((r) => r.rating).toFixed(1)}★${mean((r) => r.seized) ? `, seized ${mean((r) => r.seized).toFixed(1)}×` : ''}`
			);
		}
	}
}
