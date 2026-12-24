/**
 * Middleman, the drop shipping shop: you sell things you never see. Products
 * go on your page at your price; when someone orders, a supplier posts it to
 * them and you keep the difference, if there is one. Shared by client and
 * server; `dropshipService` runs it.
 *
 * It's meant to be hard: a shop run without looking loses money. What makes a
 * product sell is found out by trying, from the numbers the app shows:
 *
 * - **Most products are duds** (`knackOf`), and nobody tells you which.
 * - **Ads** bring the visitors (`adPull`): made for one audience, from one
 *   angle. Each audience likes some angles and hates others, and only one
 *   audience really wants a product. What people write under it
 *   (`adComments`) gives both away. Every ad wears out in about a week.
 * - **Trends** (`trendOf`) turn, and **copycats** (`copycats`) move in on
 *   anything that sells, so a winner doesn't last.
 * - **Suppliers** decide the cost, the wait and the quality. A supplier can be
 *   good at one thing and awful at another (`qualityOf`): a sample tells you.
 * - **Money comes late**: Middleman holds what you sold for PAYOUT_DAYS, while
 *   goods and ads are paid at once.
 * - **Stars** follow what people got. Too few and the page is taken down.
 *
 * Some suppliers are met on Undertow, are paid in VEIL, sell things nobody
 * else has, and bring heat. Knacks, audiences, trends and quality are computed
 * from the life, never stored, and only the server's view says anything about
 * them. The service settles each day once it's over.
 *
 * Product, supplier, audience, angle and ticket ids are stored. A new one is
 * only data. Balance: `scripts/sim_dropship.ts`.
 */
import { levelFor, parseSkills } from './skills';
import { newsEffect, seeded, type NewsEffect } from './news';
import { seasonOf, type SeasonId } from './seasons';

export const SHOP_APP_NAME = 'Middleman';
export const SHOP_NAME_MAX = 40;

/** Registering the shop and picking a logo. */
export const SHOP_OPEN_COST = 250;
export const SHOP_OPEN_MINUTES = 90;
/** Putting a product up: borrowing the photos, writing the page. */
export const LISTING_MINUTES = 45;
export const LISTING_XP = 5;
/** What Middleman keeps of every sale. */
export const SHOP_FEE = 0.08;
/** Days it holds the money from a sale before you get it. */
export const PAYOUT_DAYS = 5;
/** A sample of a product: its cost, plus this for the courier, and the days it takes. */
export const SAMPLE_POSTAGE = 12;
export const SAMPLE_DAYS = 2;

// ── Suppliers ──

export type SupplierId = 'crane' | 'harbour' | 'nordlund' | 'no_return' | 'night_shift' | 'finders';

export interface Supplier {
	id: SupplierId;
	name: string;
	/** Where they say they are. */
	from: string;
	pitch: string;
	/** What a product costs from them, times its `cost`. */
	cost: number;
	/** 0-1: how close their things usually are to the photo (`qualityOf` for one of them). */
	quality: number;
	/** Days in the post. */
	days: number;
	/** Before they'll deal with you: things sold, and stars. */
	needs?: { sold: number; rating: number };
	/** Met on Undertow and paid in VEIL. */
	shady?: {
		vendor: string;
		/** VEIL for the introduction, once. */
		fee: number;
		minRep: number;
		/** Police heat per thing sold, which is also how likely a parcel is to be opened. */
		heat: number;
		review: string;
		rating: number;
	};
}

export const SUPPLIERS: readonly Supplier[] = [
	{ id: 'crane', name: 'Lucky Crane Wholesale', from: 'Yiwu, China', pitch: 'Forty thousand products and one email address. It will arrive. Nobody can say in which month.', cost: 1, quality: 0.5, days: 14 },
	{ id: 'harbour', name: 'Harbour Lane Imports', from: 'A warehouse across the river', pitch: 'The same things, already here, checked by a man called Colin.', cost: 1.55, quality: 0.75, days: 3 },
	{ id: 'nordlund', name: 'Nordlund & Daughter', from: 'Aarhus, Denmark', pitch: 'The good version. They only deal with shops they would buy from themselves.', cost: 2, quality: 0.97, days: 2, needs: { sold: 60, rating: 4 } },
	{ id: 'no_return', name: 'No Return Address', from: 'Undisclosed', pitch: 'Nearly free. The parcels are warm when they arrive and the stamps are from a country that closed.', cost: 0.35, quality: 0.25, days: 21, shady: { vendor: 'no_return', fee: 120, minRep: 0, heat: 0.15, rating: 2.9, review: 'ordered a lamp. got a lamp. not that lamp' } },
	{ id: 'night_shift', name: 'The Night Shift', from: 'The same factory, after dark', pitch: 'Same machines, same people, different label. The logo is nearly right.', cost: 0.75, quality: 0.68, days: 9, shady: { vendor: 'night_shift', fee: 400, minRep: 2, heat: 0.35, rating: 4.4, review: 'my wife can\'t tell. the brand could' } },
	{ id: 'finders', name: 'Finders Keepers, bulk', from: 'The back of a lorry', pitch: 'The real thing, boxed, and in a hurry to be somewhere else. The bees are sold separately now.', cost: 1, quality: 0.95, days: 2, shady: { vendor: 'finders_keepers', fee: 900, minRep: 4, heat: 0.26, rating: 4.1, review: 'no bees this time. five stars' } }
];
export const SHADY_SUPPLIERS = SUPPLIERS.filter((s) => s.shady);
export const getSupplier = (id: unknown): Supplier | null => SUPPLIERS.find((s) => s.id === id) ?? null;

// ── Products ──

export interface Product {
	id: string;
	name: string;
	/** One of them mid-sentence, when that isn't the name in small letters. */
	one?: string;
	emoji: string;
	pitch: string;
	/** What it costs from a supplier whose `cost` is 1. */
	cost: number;
	/** What a decent one is worth to people. */
	worth: number;
	/** Who might want it. In a life, one of them does (`audienceFit`). */
	audiences: readonly AudienceId[];
	from: readonly SupplierId[];
	season?: SeasonId;
	news?: NewsEffect;
}

const OPEN: readonly SupplierId[] = ['crane', 'harbour', 'nordlund', 'no_return'];
const GADGETS: readonly SupplierId[] = [...OPEN, 'finders'];

export const PRODUCTS: readonly Product[] = [
	{ id: 'phone-case', name: 'Clear phone case', emoji: '📱', pitch: 'Clear for a week, then the colour of tea.', cost: 3, worth: 16, audiences: ['teens', 'students', 'commuters'], from: OPEN },
	{ id: 'mini-fan', name: 'Pocket fan', emoji: '🌬️', pitch: 'A small wind you can own.', cost: 5, worth: 22, audiences: ['commuters', 'retired', 'students'], from: OPEN, season: 'summer', news: 'heatwave' },
	{ id: 'umbrella', name: 'Backwards umbrella', emoji: '☔', pitch: 'Closes the wrong way, on purpose.', cost: 6, worth: 26, audiences: ['commuters', 'retired', 'parents'], from: OPEN, season: 'autumn', news: 'rain' },
	{ id: 'led-strip', name: 'LED strip lights', one: 'strip of LED lights', emoji: '💡', pitch: 'Makes any bedroom look like a very small nightclub.', cost: 6, worth: 25, audiences: ['teens', 'students', 'gym'], from: OPEN },
	{ id: 'bottle', name: 'Motivational water bottle', emoji: '💧', pitch: 'Tells you at 3 pm that you are nearly there.', cost: 6, worth: 27, audiences: ['gym', 'commuters', 'parents'], from: OPEN },
	{ id: 'pet-hoodie', name: 'Hoodie for dogs', emoji: '🐕', pitch: 'The dog did not ask for this. The dog looks incredible.', cost: 7, worth: 29, audiences: ['pets', 'parents', 'retired'], from: OPEN, season: 'winter' },
	{ id: 'posture', name: 'Posture corrector', emoji: '🧍', pitch: 'A strap that is disappointed in you.', cost: 8, worth: 33, audiences: ['commuters', 'retired', 'gym'], from: OPEN },
	{ id: 'blender', name: 'Portable blender', emoji: '🥤', pitch: 'For smoothies on the bus, which is legal.', cost: 11, worth: 40, audiences: ['gym', 'commuters', 'students'], from: GADGETS },
	{ id: 'projector', name: 'Galaxy projector', emoji: '🌌', pitch: 'The whole universe, on a damp ceiling.', cost: 13, worth: 46, audiences: ['teens', 'parents', 'students'], from: GADGETS },
	{ id: 'blanket', name: 'Blanket with sleeves', emoji: '🧣', pitch: 'A dressing gown for people who gave up on the back.', cost: 13, worth: 48, audiences: ['retired', 'students', 'pets'], from: OPEN, season: 'winter' },
	{ id: 'massage-gun', name: 'Massage gun', emoji: '💆', pitch: 'Looks like a drill, feels like a drill.', cost: 22, worth: 75, audiences: ['gym', 'retired', 'commuters'], from: GADGETS },
	{ id: 'earbuds', name: 'Wireless earbuds', one: 'pair of wireless earbuds', emoji: '🎧', pitch: 'Two of them, most of the time.', cost: 18, worth: 60, audiences: ['teens', 'gym', 'commuters'], from: [...GADGETS, 'night_shift'] },
	// Only from people without addresses
	{ id: 'moon-rock', name: 'Certified moon rock', emoji: '🌑', pitch: 'The certificate is real. It certifies that it is a rock.', cost: 9, worth: 42, audiences: ['retired', 'teens', 'parents'], from: ['no_return'] },
	{ id: 'mystery-box', name: 'Mystery box', emoji: '📦', pitch: 'A mystery to you as well.', cost: 12, worth: 55, audiences: ['teens', 'parents', 'students'], from: ['no_return'] },
	{ id: 'watch', name: 'Rollecks watch', one: 'Rollecks watch', emoji: '⌚', pitch: 'Swiss-ish. Right twice a day, like the best of them.', cost: 34, worth: 130, audiences: ['commuters', 'students', 'retired'], from: ['night_shift'] },
	{ id: 'handbag', name: 'Guccy handbag', one: 'Guccy handbag', emoji: '👜', pitch: 'Two letters away from a lawsuit.', cost: 38, worth: 145, audiences: ['parents', 'students', 'teens'], from: ['night_shift'] },
	{ id: 'trainers', name: 'Limited trainers', one: 'pair of limited trainers', emoji: '👟', pitch: 'One of only five hundred pairs. You have nine hundred.', cost: 42, worth: 150, audiences: ['teens', 'gym', 'students'], from: ['night_shift', 'finders'] },
	{ id: 'phone', name: 'Phone, no questions', one: 'phone', emoji: '📲', pitch: 'Factory sealed. Which factory is a long story.', cost: 105, worth: 320, audiences: ['students', 'commuters', 'parents'], from: ['finders'] }
];
export const itemName = (product: Product) => product.one ?? product.name.toLowerCase();
export const getProduct = (id: unknown): Product | null => PRODUCTS.find((p) => p.id === id) ?? null;

const cents = (n: number) => Math.round(n * 100) / 100;

/** What one costs you from a supplier: dollars, or VEIL from a shady one. */
export const unitCost = (product: Product, supplier: Supplier) => cents(product.cost * supplier.cost);

/** How good this supplier's version of a product is in this life, 0-1. */
export function qualityOf(gameId: number, product: Product, supplier: Supplier): number {
	const luck = (seeded('dropship-quality', gameId, product.id, supplier.id)() - 0.5) * 2;
	return Math.min(1, Math.max(0.05, supplier.quality + luck * QUALITY_SPREAD));
}
const QUALITY_SPREAD = 0.22;
export function qualityWord(quality: number): { label: string; tone: 'good' | 'bad' | 'neutral' } {
	if (quality >= 0.85) return { label: 'Better than the photo', tone: 'good' };
	if (quality >= 0.65) return { label: 'Like the photo', tone: 'good' };
	if (quality >= 0.45) return { label: 'Like the photo, from a distance', tone: 'neutral' };
	return { label: 'You wouldn\'t give it to someone you like', tone: 'bad' };
}

/** Why a supplier won't deal with the shop, or null. */
export function supplierProblem(supplier: Supplier, shop: { sold: number; rating: number; contacts: readonly string[] }): string | null {
	if (supplier.shady && !shop.contacts.includes(supplier.id)) return 'Nobody has introduced you';
	if (supplier.needs && (shop.sold < supplier.needs.sold || shop.rating < supplier.needs.rating)) {
		return `Wants ${supplier.needs.sold} sales and ${supplier.needs.rating} stars first`;
	}
	return null;
}

// ── Ads ──

/** What you can spend on a product's ad each day. */
export const AD_BUDGETS = [0, 10, 25, 60, 150] as const;

export const AUDIENCES = [
	{ id: 'teens', label: 'Teenagers' },
	{ id: 'students', label: 'Students' },
	{ id: 'commuters', label: 'Commuters' },
	{ id: 'gym', label: 'Gym people' },
	{ id: 'parents', label: 'Tired parents' },
	{ id: 'pets', label: 'Pet people' },
	{ id: 'retired', label: 'The retired' }
] as const;
export type AudienceId = (typeof AUDIENCES)[number]['id'];
export const getAudience = (id: unknown) => AUDIENCES.find((a) => a.id === id) ?? null;

export const ANGLES = [
	{ id: 'shout', label: 'A man shouting', blurb: '"STOP SCROLLING." He is very close to the camera.' },
	{ id: 'soft', label: 'Soft light, soft piano', blurb: 'Nobody says what it is until the end.' },
	{ id: 'scarce', label: 'Only three left', blurb: 'There have been three left since March.' },
	{ id: 'story', label: 'My grandmother\'s story', blurb: 'You do not have a grandmother in this industry.' }
] as const;
export type AngleId = (typeof ANGLES)[number]['id'];
export const getAngle = (id: unknown) => ANGLES.find((a) => a.id === id) ?? null;

/** Making an ad for a product, and what you learn. */
export const AD_MINUTES = 60;
export const AD_XP = 6;
/** How an ad turns out: a roll between these, and more per level of Creativity. */
const AD_QUALITY = { min: 0.6, max: 1.1 } as const;
const AD_QUALITY_PER_LEVEL = 0.05;
/** What's left of an ad's pull after each day it has run. */
const AD_WEAR = 0.88;

export const rollAd = (skills: string | null, rand: () => number) =>
	AD_QUALITY.min + rand() * (AD_QUALITY.max - AD_QUALITY.min) + AD_QUALITY_PER_LEVEL * levelFor(parseSkills(skills).creativity ?? 0);

/** How an audience takes to an angle in this life: one they love, one they can't stand. Holds for every product. */
export function angleFit(gameId: number, audience: AudienceId, angle: AngleId): number {
	const rand = seeded('dropship-angle', gameId, audience);
	const love = Math.floor(rand() * ANGLES.length);
	const hate = (love + 1 + Math.floor(rand() * (ANGLES.length - 1))) % ANGLES.length;
	const i = ANGLES.findIndex((a) => a.id === angle);
	return i === love ? 1.3 : i === hate ? 0.4 : 0.8;
}

/** How much an audience wants a product in this life: one does, one might, the rest are being polite. */
export function audienceFit(gameId: number, product: Product, audience: AudienceId): number {
	const rand = seeded('dropship-audience', gameId, product.id);
	const best = Math.floor(rand() * product.audiences.length);
	const second = (best + 1 + Math.floor(rand() * (product.audiences.length - 1))) % product.audiences.length;
	if (product.audiences[best] === audience) return 1;
	return product.audiences[second] === audience ? 0.5 : 0.2;
}

export interface Ad {
	audience: AudienceId;
	angle: AngleId;
	/** How well it came out (`rollAd`). */
	quality: number;
	/** The day it was made. */
	day: number;
}
export const adWear = (ad: Ad, day: number) => AD_WEAR ** Math.max(0, day - ad.day);
/** How well an ad pulls people in on a day. */
export const adPull = (gameId: number, ad: Ad, day: number) => ad.quality * angleFit(gameId, ad.audience, ad.angle) * adWear(ad, day);
export function wearWord(ad: Ad, day: number): { label: string; tone: 'good' | 'bad' | 'neutral' } {
	const left = adWear(ad, day);
	if (left > 0.75) return { label: 'Fresh', tone: 'good' };
	if (left > 0.45) return { label: 'People have seen it', tone: 'neutral' };
	return { label: 'People are sick of it', tone: 'bad' };
}

/** Days an ad runs before anybody has written under it. */
export const COMMENT_DAYS = 2;
const ON_AUDIENCE = {
	right: ['Where has this been all my life.', 'I sent this to everyone I know. We all want one.', 'How did you know.'],
	near: ['My cousin would like this, I think. We don\'t talk.', 'I would, if it were free.', 'It\'s nice. I nearly felt something.'],
	wrong: ['Why am I being shown this.', 'Is this meant for somebody else?', 'I don\'t know what this is and I am not going to find out.']
} as const;
const ON_ANGLE = {
	love: ['I watched it twice.', 'Best advert I have seen this year. I have seen all of them.', 'I turned the sound ON for this.'],
	fine: ['It\'s an advert.', 'Seen worse. Seen better. Seen everything.', 'My thumb slowed down a little.'],
	hate: ['Reported.', 'I closed the app, and then I closed my eyes.', 'Whoever made this should have to live in it.']
} as const;
/** What people write under an ad: whether it's for them, then what they think of how it goes. The way to learn both. */
export function adComments(gameId: number, product: Product, ad: Ad): string[] {
	const rand = seeded('dropship-comments', gameId, product.id, ad.audience, ad.angle, ad.day);
	const one = (pool: readonly string[]) => pool[Math.floor(rand() * pool.length)];
	const wanted = audienceFit(gameId, product, ad.audience);
	const liked = angleFit(gameId, ad.audience, ad.angle);
	return [one(wanted >= 1 ? ON_AUDIENCE.right : wanted >= 0.5 ? ON_AUDIENCE.near : ON_AUDIENCE.wrong), one(liked > 1 ? ON_ANGLE.love : liked < 0.5 ? ON_ANGLE.hate : ON_ANGLE.fine)];
}

// ── Trends ──

/** Days between a trend's turning points. */
const TREND_DAYS = 6;
/** How much a season or the day's news does for the thing made for it. */
const SEASON_DEMAND = 1.4;
const NEWS_DEMAND = 2.5;

/** How wanted a product is on a day, times the usual. */
export function trendOf(gameId: number, product: Product, day: number): number {
	const point = (n: number) => {
		const rand = seeded('dropship-trend', gameId, product.id, n);
		const roll = rand();
		if (roll < 0.14) return 2.4 + rand() * 1.2;
		if (roll < 0.5) return 1 + rand() * 0.5;
		return 0.5 + rand() * 0.5;
	};
	// Each product turns on a day of its own
	const at = day + Math.floor(seeded('dropship-turn', gameId, product.id)() * TREND_DAYS);
	const n = Math.floor(at / TREND_DAYS);
	const along = (at % TREND_DAYS) / TREND_DAYS;
	const base = point(n) * (1 - along) + point(n + 1) * along;
	return base * (product.season === seasonOf(day).season.id ? SEASON_DEMAND : 1) * (product.news && newsEffect(gameId, day) === product.news ? NEWS_DEMAND : 1);
}

export interface TrendWord {
	label: string;
	tone: 'good' | 'bad' | 'neutral';
}
/** The trend in words: where it is, and where it's heading. */
export function trendWord(gameId: number, product: Product, day: number): TrendWord {
	const now = trendOf(gameId, product, day);
	const soon = trendOf(gameId, product, day + 2);
	if (now >= 2) return soon < now * 0.85 ? { label: 'Everywhere, but fading', tone: 'neutral' } : { label: 'Everyone wants one', tone: 'good' };
	if (soon > now * 1.2) return { label: 'Catching on', tone: 'good' };
	if (soon < now * 0.8) return { label: 'Going out of fashion', tone: 'bad' };
	return now >= 1 ? { label: 'Steady', tone: 'neutral' } : { label: 'Quiet', tone: 'bad' };
}

// ── What sells ──

/** How sellable a product turns out to be in this life. Most aren't, and only trying tells. */
export function knackOf(gameId: number, product: Product): number {
	const rand = seeded('dropship-knack', gameId, product.id);
	const roll = rand();
	if (roll < 0.5) return 0.25 + rand() * 0.25;
	if (roll < 0.8) return 0.65 + rand() * 0.3;
	return 1.15 + rand() * 0.35;
}

/** Days of your own sales that other shops notice, and how many of them it takes to halve yours. */
export const COPYCAT_DAYS = 14;
const COPYCAT_SALES = 45;
/** Other shops selling the same thing, once yours sells. */
export const copycats = (recentSales: number) => Math.round(recentSales / 6);
const crowding = (recentSales: number) => 1 / (1 + recentSales / COPYCAT_SALES);

// ── A day in the shop ──

/** Visitors a product gets with no ad, at 5 stars. */
const VISITORS_BASE = 4;
/** Visitors from an ordinary ad: this times the budget to a power, so the next dollar buys less. */
const VISITORS_PER_AD = 5.5;
const VISITORS_AD_POWER = 0.82;
/** Your followers on Lens look in, shared between what you sell. */
const VISITORS_PER_FOLLOWER = 0.3;
const VISITORS_FOLLOWER_POWER = 0.6;
/** Share of visitors who buy something good at a fair price, for a product of BUY_WORTH dollars. Dearer things take more thinking about. */
const BUY_RATE = 0.07;
const BUY_WORTH = 25;
const BUY_WORTH_POWER = 0.7;
/** How hard a price puts people off. */
const PRICE_PULL = 2.2;
/** Without an ad nobody in particular is looking. */
const NO_AUDIENCE = 0.4;
/** The chance of a parcel being opened, per point of heat the day's sales brought. */
const SEIZE_PER_HEAT = 0.025;
/** What a seizure does, on top of the payouts you lose. */
export const SEIZE_HEAT = 15;
export const SEIZE_FROZEN_DAYS = 3;

export interface ListingDay {
	gameId: number;
	day: number;
	product: Product;
	supplier: Supplier;
	price: number;
	ad: Ad | null;
	budget: number;
	/** What you've sold of it in the last COPYCAT_DAYS. */
	recentSales: number;
	/** The shop's stars, how many products it has up, and your followers. */
	rating: number;
	listings: number;
	followers: number;
}

/** Visitors and orders a product gets on a day, on average. Visitors tell you about the ad; how many of them buy, about everything else. */
export function expectedDay(input: ListingDay): { visitors: number; orders: number } {
	const { gameId, day, product, supplier, ad } = input;
	const stars = 0.35 + 0.1625 * (input.rating - 1);
	const visitors =
		VISITORS_BASE * stars +
		(VISITORS_PER_FOLLOWER * Math.max(0, input.followers) ** VISITORS_FOLLOWER_POWER) / Math.max(1, input.listings) +
		(ad ? VISITORS_PER_AD * input.budget ** VISITORS_AD_POWER * adPull(gameId, ad, day) : 0);
	const buys =
		BUY_RATE *
		(BUY_WORTH / product.worth) ** BUY_WORTH_POWER *
		Math.exp(-PRICE_PULL * (input.price / product.worth - 1)) *
		knackOf(gameId, product) *
		trendOf(gameId, product, day) *
		(ad && input.budget > 0 ? audienceFit(gameId, product, ad.audience) : NO_AUDIENCE) *
		crowding(input.recentSales) *
		stars *
		(1 / (1 + supplier.days / 20));
	return { visitors, orders: visitors * Math.min(0.5, buys) };
}

/** Share of orders sent back: worse things come back more. */
export const returnRate = (quality: number) => 0.02 + 0.3 * (1 - quality) ** 1.6;

/** A whole number of orders around an average (Poisson). */
export function rollOrders(mean: number, rand: () => number): number {
	let n = 0;
	for (let left = mean + Math.log(1 - rand()); left > 0; left += Math.log(1 - rand())) n++;
	return n;
}

/** How many of `n` things happen, each with this chance. */
export function rollShare(n: number, chance: number, rand: () => number): number {
	let hits = 0;
	for (let i = 0; i < n; i++) if (rand() < chance) hits++;
	return hits;
}

/** The chance the day's parcels get somebody a knock on the door. */
export const seizeChance = (heat: number) => 1 - Math.exp(-heat * SEIZE_PER_HEAT);

// ── Stars ──

/** Where a new shop's stars start (nobody has said anything yet). */
export const RATING_START = 3;
/** Below this, with enough reviews to mean it, Middleman takes the page down for a while, and gives it one more go. */
export const TAKEDOWN = { rating: 2.2, reviews: 12, days: 5, after: 2.7 } as const;
/** Share of buyers who leave a review of their own accord. */
export const REVIEW_CHANCE = 0.3;
/** The stars are an average over about this many reviews, so an old shop can still turn around. */
const REVIEW_MEMORY = 30;

/** The stars a buyer tends to give, for what they got, how long they waited and what they paid. */
export function expectedStars(price: number, product: Product, supplier: Supplier, quality: number): number {
	const dear = Math.max(0, price / product.worth - 1);
	return Math.min(5, Math.max(1, 1.6 + 3.6 * quality - (supplier.days / 21) * 0.9 - dear * 2));
}
export const rollStars = (expected: number, rand: () => number) => Math.min(5, Math.max(1, Math.round(expected + (rand() - 0.5) * 2)));

/** The shop's stars after a review. */
export function withReview(shop: { rating: number; reviews: number }, stars: number): { rating: number; reviews: number } {
	const reviews = shop.reviews + 1;
	return { reviews, rating: shop.rating + (stars - shop.rating) / Math.min(reviews, REVIEW_MEMORY) };
}

const REVIEWS: Record<1 | 2 | 3 | 4 | 5, readonly string[]> = {
	1: ['Arrived as a photo of the {item}.', 'I would give this zero stars but it says I have to be fair.', 'My {item} came with a note that said "sorry".', 'Broke while I was reading the instructions. There were no instructions.', 'It smells of a different country\'s rain.'],
	2: ['Smaller than my expectations, and I have met my expectations.', 'It works if you hold it a certain way and believe.', 'The {item} is fine. The box had teeth marks.', 'Not what was in the picture. Not what was in any picture.'],
	3: ['It is a {item}.', 'Took a while. I had forgotten who I was when I ordered it.', 'Does what it says, but it says very little.', 'My cat likes the packaging.'],
	4: ['Better than it has any right to be.', 'Good {item}. One star off because my brother wanted one too and now we both have one.', 'Came quickly. I was not even dressed.', 'Would buy again, though I hope I never need to.'],
	5: ['I bought one for everybody I am still speaking to.', 'This {item} has done more for me than the last two years of therapy.', 'Perfect. Suspiciously perfect. Thank you.', 'I held it up to the light and cried a little.', 'My husband left, but the {item} is still here.']
};
const fill = (text: string, product: Product) => text.replace(/\{item\}/g, () => itemName(product));
export function reviewText(stars: number, product: Product, rand: () => number): string {
	const pool = REVIEWS[Math.min(5, Math.max(1, Math.round(stars))) as 1 | 2 | 3 | 4 | 5];
	return fill(pool[Math.floor(rand() * pool.length)], product);
}

const CUSTOMERS = ['Brenda K.', 'Tomasz', 'a_dad_of_3', 'Mrs. Whitlock', 'Yusuf A.', 'lena.reads', 'Gary (the other one)', 'Priya S.', 'Uncle Mo', 'Margit', 'nightbus_nina', 'Dr. Feld', 'Oscar P.', 'Someone\'s Gran', 'K. Lindqvist', 'big_colin_82'];
export const customerName = (rand: () => number) => CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)];

// ── The inbox ──

/** Chance per order that somebody writes to you about it, up to one a day. */
export const TICKET_CHANCE = 0.12;
/** Days before they give up on you and write a review instead. */
export const TICKET_DAYS = 3;
/** Stars from a customer whose money you gave back, and one you didn't answer or who saw through you. */
export const TICKET_STARS = { refunded: 5, angry: 1 } as const;
export const TICKET_XP = 4;
/** Talking your way out: this chance, plus this per level of Charisma. */
export const excuseChance = (skills: string | null) => Math.min(0.95, 0.25 + 0.06 * levelFor(parseSkills(skills).charisma ?? 0));

export interface Ticket {
	id: string;
	/** What they write. */
	text: string;
	/** What you could say instead of giving the money back. */
	excuse: string;
	/** How it goes when they believe you, and when they don't. */
	believed: string;
	doubted: string;
	/** Which orders it can be about. */
	when?: 'slow' | 'poor' | 'shady';
}

export const TICKETS: readonly Ticket[] = [
	{ id: 'where', text: 'Hello, where is my {item}? The tracking says "at sea". I live nowhere near the sea.', excuse: 'It is taking the scenic route.', believed: 'They hope it is having a nice time.', doubted: 'They have looked at a map.', when: 'slow' },
	{ id: 'birthday', text: 'The {item} was for my son\'s birthday. He is now a different age.', excuse: 'It\'s for his next one. Early.', believed: 'They thank you for thinking ahead.', doubted: 'The son has written the review himself.', when: 'slow' },
	{ id: 'forgot', text: 'A {item} has arrived. I do not remember ordering it. The date on the order is from before I moved here.', excuse: 'A gift, from who you used to be.', believed: 'They needed to hear that today.', doubted: 'They have never been anyone else, and want that on record.', when: 'slow' },
	{ id: 'humming', text: 'My {item} hums at night. Is it supposed to hum?', excuse: 'That means it\'s working.', believed: 'They have started humming back.', doubted: 'It stopped humming. Then it started talking about you.', when: 'poor' },
	{ id: 'smell', text: 'Why does the {item} smell of fish?', excuse: 'That\'s the freshness.', believed: 'They agree that it is very fresh.', doubted: 'They have a nose, they say, and a lawyer.', when: 'poor' },
	{ id: 'size', text: 'The {item} is eleven centimetres tall. In the photo a grown woman was holding it with both arms.', excuse: 'She is a very small woman.', believed: 'They apologise, and wish her well.', doubted: 'They found the woman. She is six foot one.', when: 'poor' },
	{ id: 'logo', text: 'I took my {item} to the real shop to be repaired. They all came out to look at it.', excuse: 'It\'s a rare edition.', believed: 'They have insured it.', doubted: 'The shop asked for your address.', when: 'shady' },
	{ id: 'name', text: 'There is a name written inside my {item}. It isn\'t my name. It says "please".', excuse: 'All our products are signed by the artist.', believed: 'They have framed it.', doubted: 'They looked the name up.', when: 'shady' },
	{ id: 'two', text: 'I ordered one {item} and received two. I am an honest person and this has ruined my week.', excuse: 'Keep it. You\'ve been chosen.', believed: 'They sleep again.', doubted: 'They do not want to be chosen.' },
	{ id: 'wife', text: 'My wife says I didn\'t need a {item}. Please write to her and explain.', excuse: 'Dear wife: he did.', believed: 'She has ordered one herself.', doubted: 'She has written back. It is long.' },
	{ id: 'neighbour', text: 'You left my {item} with a neighbour. We haven\'t spoken since 2011.', excuse: 'We thought it was time.', believed: 'They are having dinner on Thursday.', doubted: 'It was not time.' },
	{ id: 'review', text: 'I would like my money back for the {item}. There is nothing wrong with it. I just miss the money.', excuse: 'The money misses you too.', believed: 'That was all they wanted.', doubted: 'They can tell when money is lying.' }
];
export const getTicket = (id: unknown): Ticket | null => TICKETS.find((t) => t.id === id) ?? null;
export const ticketText = (ticket: Ticket, product: Product) => fill(ticket.text, product);

/** Something for somebody to write about an order from this supplier. */
export function pickTicket(supplier: Supplier, quality: number, rand: () => number): Ticket {
	const fits = TICKETS.filter((t) => !t.when || (t.when === 'slow' && supplier.days >= 9) || (t.when === 'poor' && quality <= 0.6) || (t.when === 'shady' && supplier.shady));
	return fits[Math.floor(rand() * fits.length)];
}
