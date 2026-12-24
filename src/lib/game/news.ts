/**
 * The city's daily news: one headline per day, the same every time for a
 * given life and day (seeded on the game id and day, never stored). Most are
 * flavour; a few change the day:
 *
 * - **Heatwave**: needs rise faster (`needsRiseFactor`, read by `spendTime`).
 * - **Transit strike**: getting around takes longer unless you have your own
 *   wheels (`transport.ts`).
 * - **Rainstorm**: fewer people out in the open (`encounterFactor`, read by
 *   events.ts' `encounterChanceMultiplier`).
 *
 * The feed gets each day's headline once (cityLifeService's catch-up).
 * On a holiday (holidays.ts) the paper is about that, unless the day has news
 * that changes something. Shared by client and server.
 */
import { holidayOn } from './holidays';

export type NewsEffect = 'heatwave' | 'strike' | 'rain';

export interface Headline {
	text: string;
	effect: NewsEffect | null;
}

/** Chance, per day, of each kind of day that changes something. The rest is flavour. */
export const NEWS_EFFECT_CHANCE: Record<NewsEffect, number> = {
	heatwave: 0.05,
	strike: 0.03,
	rain: 0.08
};

/** How much faster fatigue builds in a heatwave. */
export const HEATWAVE_FATIGUE_FACTOR = 1.25;

/** Encounter chance outdoors in a rainstorm, as a share of usual. */
export const RAIN_OUTDOOR_ENCOUNTER_FACTOR = 0.4;

/** Location kinds the rain empties (city.ts' LOCATION_KINDS). */
export const RAIN_KINDS: readonly string[] = ['outdoors'];

const EFFECT_HEADLINES: Record<NewsEffect, string[]> = {
	heatwave: [
		'Heatwave grips {city}: hottest day of the year forecast, residents told to stay in the shade.',
		'{city} swelters as temperatures soar; ice-cream vans report record sales.'
	],
	strike: [
		'Transit strike: buses and trams across {city} stand idle as drivers walk out over pay.',
		'Rail and bus workers strike; {city} commuters face long waits and packed pavements.'
	],
	rain: [
		'Storm warning: heavy rain set to batter {city} all day. Parks expected to be deserted.',
		'Downpour floods {city} underpasses; forecasters say it won\'t let up before tonight.'
	]
};

const FLAVOUR_HEADLINES = [
	'{city} council approves a new cycle lane, then argues about it for three hours.',
	'Local bakery wins regional croissant award; queue reported round the block.',
	'Escaped parrot spotted on the town hall clock, reportedly swearing at pigeons.',
	'{city} museum unveils a long-lost painting found behind a radiator.',
	'Pothole on the high street now "big enough to have its own postcode", say residents.',
	'Rents in {city} up again, says a report nobody at the estate agent will comment on.',
	'Charity fun run raises record sum; one runner finishes dressed as a sofa.',
	'New rooftop bar opens downtown; neighbours less thrilled than the guest list.',
	'Football: {city} United snatch a last-minute draw, fans call it "basically a win".',
	'Tech start-up promises to "disrupt" laundry; {city} launderettes unconcerned.',
	'Swans hold up traffic on the river bridge for forty minutes. No arrests.',
	'Mayor promises to fix the trams "by spring". Which spring remains unclear.',
	'Clear skies and a light breeze: a perfect day forecast for {city}.',
	'Lost wallet returned with every penny; owner "restored faith in humanity".',
	'Night bus route extended after years of petitions from the bar crowd.',
	'Local author\'s novel set in {city} tops the bestseller list.',
	'Street art appears overnight on the old warehouse; council undecided whether to clean it.',
	'{city} zoo welcomes twin red panda cubs; names to be chosen by public vote.',
	'Survey finds {city} residents drink more coffee than anywhere else in the region.',
	'Roadworks on the ring road enter their third month; detour signs now "a local landmark".'
];

/** A small deterministic generator: the same seed always gives the same 0-1 numbers. */
export function seeded(...parts: (number | string)[]): () => number {
	let h = 2166136261;
	for (const ch of parts.join(':')) {
		h ^= ch.charCodeAt(0);
		h = Math.imul(h, 16777619);
	}
	let state = h >>> 0;
	return () => {
		// mulberry32
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The day's headline for a life ({city} filled in by `headlineText`). */
export function headlineFor(gameId: number, day: number): Headline {
	const rand = seeded('news', gameId, day);
	const roll = rand();
	let cumulative = 0;
	for (const effect of Object.keys(NEWS_EFFECT_CHANCE) as NewsEffect[]) {
		cumulative += NEWS_EFFECT_CHANCE[effect];
		if (roll < cumulative) {
			const pool = EFFECT_HEADLINES[effect];
			return { text: pool[Math.floor(rand() * pool.length)], effect };
		}
	}
	const holiday = holidayOn(day);
	if (holiday) return { text: holiday.headline, effect: null };
	return { text: FLAVOUR_HEADLINES[flavourOrder(gameId)[day % FLAVOUR_HEADLINES.length]], effect: null };
}

/**
 * The flavour headlines in an order of the life's own (seeded shuffle), read
 * a day at a time, so one doesn't come round again for a good while.
 */
function flavourOrder(gameId: number): number[] {
	const rand = seeded('flavour', gameId);
	const order = FLAVOUR_HEADLINES.map((_, i) => i);
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	return order;
}

/** The headline as it reads, with the city's name. */
export function headlineText(gameId: number, day: number, cityName: string): string {
	return headlineFor(gameId, day).text.replace(/\{city\}/g, cityName);
}

export function newsEffect(gameId: number, day: number): NewsEffect | null {
	return headlineFor(gameId, day).effect;
}

/** Factor on how fast fatigue builds today (a heatwave), 1 otherwise. */
export function needsRiseFactor(gameId: number, day: number): number {
	return newsEffect(gameId, day) === 'heatwave' ? HEATWAVE_FATIGUE_FACTOR : 1;
}

/** Factor on the encounter chance at a kind of place today (rain empties the outdoors). */
export function weatherEncounterFactor(gameId: number, day: number, kind: string): number {
	return newsEffect(gameId, day) === 'rain' && RAIN_KINDS.includes(kind) ? RAIN_OUTDOOR_ENCOUNTER_FACTOR : 1;
}

/** One line for scenarios when today's news changes how the city feels, else ''. */
export function weatherLine(gameId: number, day: number): string {
	switch (newsEffect(gameId, day)) {
		case 'heatwave':
			return 'It is a sweltering heatwave day in the city.';
		case 'strike':
			return 'There is a transit strike today: no buses or trams, and the streets are clogged.';
		case 'rain':
			return 'Heavy rain has been pouring down all day.';
		default:
			return '';
	}
}
