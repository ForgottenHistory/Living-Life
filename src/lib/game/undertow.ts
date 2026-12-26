/**
 * Undertow, the dark market on the home computer: hacking software, favours
 * and odd parcels, brokers for what you've stolen, paid jobs, and a board
 * where people talk. Data and pure helpers shared by client and server;
 * `undertowService` runs it.
 *
 * It all runs on **VEIL**, which is where stolen money lands too. One VEIL is
 * a dollar, but getting it out as cash costs a wash (`WASHES`).
 *
 * Offers, prices for loot and the board are computed from the life and the
 * day, never stored. Listing, job and parcel ids are stored once bought.
 */
import type { LootKind, SupplyId, Tier, ToolId } from './hacking';
import { MARKS } from './hackMarks';
import { seeded } from './news';
import { STOCKS, fromHourIndex, hourIndex, marketOpen, nextOpen, percentLabel, priceHistory } from './stocks';
import { DAYS_PER_WEEK, HOURS_PER_DAY, weekdayLabel } from './clock';

export const UNDERTOW_NAME = 'Undertow';

export const veil = (n: number) => `${Math.round(n).toLocaleString('en-US')} VEIL`;

// ── The wallet ──

export const WASHES = [
	{ id: 'quick', label: 'Quick wash', fee: 0.25, days: 0, blurb: 'Through a car wash that has never seen a car. Cash now.' },
	{ id: 'slow', label: 'Slow wash', fee: 0.1, days: 2, blurb: 'Through a chain of launderettes, on a gentle cycle. Cash in two days.' }
] as const;
export type WashId = (typeof WASHES)[number]['id'];
export const getWash = (id: string) => WASHES.find((w) => w.id === id) ?? null;

// ── What's for sale ──

export interface Listing {
	id: string;
	/** software: yours for good. supply: used up. favour: done at once. parcel: left somewhere for you. */
	kind: 'software' | 'supply' | 'favour' | 'parcel';
	name: string;
	pitch: string;
	/** What it does, plainly. */
	effect: string;
	price: number;
	vendor: string;
	/** What buyers say, out of 5. */
	rating: number;
	review: string;
	/** Reputation (hacking.ts HACKER_RANKS) before they'll sell to you. */
	minRep: number;
	/** Computer power it runs on (software). */
	minPower?: number;
}

export const LISTINGS: readonly (Listing & ({ id: ToolId | SupplyId | FavourId | ParcelId }))[] = [
	// Software
	{ id: 'vpn', kind: 'software', name: 'Nightrail', pitch: 'Your signal, sent the long way round. It has seen more of the world than you have.', effect: 'The trace takes 15% longer', price: 350, vendor: 'conductor', rating: 4.8, review: 'came out in Peru. nice weather', minRep: 0 },
	{ id: 'skeleton', kind: 'software', name: 'Skeleton', pitch: 'Every lock has a second opinion.', effect: '2 more guesses at every password', price: 300, vendor: 'old_marrow', rating: 4.6, review: 'opened my ex\'s account and my own feelings', minRep: 0 },
	{ id: 'crib', kind: 'software', name: 'Process of Elimination', pitch: 'Does the thinking. Takes none of the credit.', effect: 'A wrong password crosses out every word it can\'t be, and half the tripwires show', price: 2500, vendor: 'red_pen', rating: 4.8, review: 'used it on my dating life. one left', minRep: 10 },
	{ id: 'keylogger', kind: 'software', name: 'Keylogger', pitch: 'Listens to them type. Learns a lot about their spelling.', effect: 'Half as many words at every password, and shorter echoes', price: 6000, vendor: 'clickclack', rating: 4.7, review: 'he hits the space bar like it owes him', minRep: 30, minPower: 2 },
	{ id: 'passkey', kind: 'software', name: 'Passkey', pitch: 'Every password is just a question. This one knows what they want to hear.', effect: 'Passwords and echoes open by themselves', price: 20000, vendor: 'open_sesame', rating: 5, review: 'forgot how to read. do not care', minRep: 70, minPower: 3 },
	{ id: 'harmonizer', kind: 'software', name: 'Harmonizer', pitch: 'Hums along until the signal thinks you are the signal.', effect: 'Easier signals, spin locks and tunnels', price: 420, vendor: 'choirboy', rating: 4.4, review: 'dog hates it. works', minRep: 2 },
	{ id: 'injector', kind: 'software', name: 'Deepwell Injector', pitch: 'One more slot than the manual says you have.', effect: 'Breach buffer +1, and more time for circuits', price: 650, vendor: 'wellwisher', rating: 4.7, review: 'do not look into the well', minRep: 4 },
	{ id: 'mole', kind: 'software', name: 'Mole', pitch: 'Follows you in, tidies up, says nothing.', effect: 'They notice you 40% less often', price: 1100, vendor: 'soft_paws', rating: 4.9, review: 'it left me a little hat', minRep: 6, minPower: 2 },
	{ id: 'mesh', kind: 'software', name: 'Nightrail Mesh', pitch: 'Forty thousand strangers, each holding one word of your name.', effect: 'The trace takes 30% longer (instead of 15%)', price: 1900, vendor: 'conductor', rating: 5, review: 'who am I. genuinely', minRep: 10, minPower: 2 },
	{ id: 'tailwind', kind: 'software', name: 'Tailwind', pitch: 'A packet with a bit of padding, and nowhere it has to be.', effect: '2 more shields in every tunnel', price: 350, vendor: 'bumper_sticker', rating: 4.5, review: 'hit everything. arrived anyway. like me', minRep: 2 },
	{ id: 'surge', kind: 'software', name: 'Surge Protector', pitch: 'The power comes on when you say so.', effect: 'Circuits have no countdown', price: 600, vendor: 'fusebox_annie', rating: 4.8, review: 'also fixed my toaster. did not ask it to', minRep: 4 },
	{ id: 'shoes', kind: 'software', name: 'Soft Shoes', pitch: 'Step on anything you like. Nobody will hear a thing.', effect: 'Tripwires you touch make no noise', price: 1200, vendor: 'soft_paws', rating: 4.7, review: 'wore them to a wedding', minRep: 6 },
	{ id: 'pitch', kind: 'software', name: 'Perfect Pitch', pitch: 'Hears it once. Hums it for the rest of its life.', effect: 'Echoes are over one round sooner', price: 1400, vendor: 'choirboy', rating: 4.6, review: 'knows which stair creaks and in what key', minRep: 8 },
	{ id: 'molasses', kind: 'software', name: 'Molasses', pitch: 'Pour it in. Wait. That is the whole trick.', effect: 'Spin locks turn 40% slower', price: 1600, vendor: 'slow_hands', rating: 4.9, review: 'my whole computer smells of biscuits', minRep: 10 },
	{ id: 'backfire', kind: 'software', name: 'Backfire', pitch: 'They came in through a door. It opens both ways.', effect: 'Throwing somebody out takes 12 points off the trace (instead of 4)', price: 2200, vendor: 'return_to_sender', rating: 4.8, review: 'he apologised. in writing', minRep: 10 },
	{ id: 'doorman', kind: 'software', name: 'Doorman', pitch: 'Big coat. Short list. You are the only one on it.', effect: 'Stops half of everyone who hits back before they get in', price: 4500, vendor: 'velvet_rope', rating: 4.9, review: 'would not let me in either at first', minRep: 20, minPower: 2 },
	{ id: 'autopilot', kind: 'software', name: 'Autopilot', pitch: 'Hands off the wheel. It prefers it that way.', effect: 'Tunnels and spin locks open by themselves', price: 15000, vendor: 'bumper_sticker', rating: 5, review: 'took me places I had not chosen. better ones', minRep: 50, minPower: 3 },
	{ id: 'blackwall', kind: 'software', name: 'Black Wall', pitch: 'There is something on the other side of it. That is not your problem now.', effect: 'Nobody can hit you back. Ever', price: 25000, vendor: 'velvet_rope', rating: 5, review: 'so quiet. I can hear it breathing', minRep: 70, minPower: 3 },
	// Used up
	{ id: 'eject', kind: 'supply', name: 'Eject Button', pitch: 'Big. Red. You have wanted to press one all your life.', effect: 'Throws out somebody hitting back at once', price: 160, vendor: 'return_to_sender', rating: 4.9, review: 'pressed it. felt tall', minRep: 0 },
	{ id: 'smoke', kind: 'supply', name: 'Smoke', pitch: 'For when they are close. Points them at a man called Terry.', effect: 'Takes 30 points off the trace, once', price: 120, vendor: 'terrys_friend', rating: 4.5, review: 'sorry Terry', minRep: 0 },
	{ id: 'leech', kind: 'supply', name: 'Leech', pitch: 'Small, quiet, always hungry.', effect: 'Leave it on a bank account: it feeds you daily until it\'s found', price: 50, vendor: 'pondlife', rating: 4.3, review: 'named mine Gary', minRep: 2 },
	{ id: 'zeroday', kind: 'supply', name: 'Zero-day', pitch: 'A door nobody has told them about yet.', effect: 'Opens any one lock at once', price: 480, vendor: 'n0body', rating: 4.9, review: '', minRep: 6 },
	// Favours
	{ id: 'cooler', kind: 'favour', name: 'Mislaid evidence', pitch: 'A box falls behind a cabinet at Central Precinct. It happens.', effect: 'Police heat −40', price: 900, vendor: 'desk_sergeant', rating: 4.7, review: 'he is so clumsy. bless him', minRep: 0 },
	{ id: 'record', kind: 'favour', name: 'A quiet correction', pitch: 'Clerks make mistakes. Some of them are for sale.', effect: 'One arrest comes off your record', price: 2400, vendor: 'form_27b', rating: 4.8, review: 'my own mother believes me now', minRep: 4 },
	{ id: 'followers', kind: 'favour', name: '400 admirers', pitch: 'They have names, faces and opinions. None of them exist.', effect: '+400 followers on Lens', price: 260, vendor: 'warm_bodies', rating: 3.9, review: 'one of them asked me for money', minRep: 0 },
	{ id: 'tip', kind: 'favour', name: 'A word from the inside', pitch: 'Somebody\'s assistant is underpaid and has a very good memory.', effect: 'Which stock moves most by the next close, and which way. In your Vault', price: 380, vendor: 'the_assistant', rating: 4.9, review: 'bought a boat. sold the boat. bought two', minRep: 2 },
	// Parcels
	{ id: 'pills', kind: 'parcel', name: 'Night-shift pills', pitch: 'What the lorry drivers take. Unlabelled, chalky, tastes of Tuesday.', effect: 'Fatigue −60 when you pick them up', price: 80, vendor: 'wide_awake_ned', rating: 4.2, review: 'cleaned the oven. twice. at 4am', minRep: 0 },
	{ id: 'sandwich', kind: 'parcel', name: 'A sandwich', pitch: 'It is a sandwich. Stop asking.', effect: 'It is a sandwich', price: 9, vendor: 'just_dave', rating: 5, review: 'honestly the best thing on here', minRep: 0 },
	{ id: 'crate', kind: 'parcel', name: 'Mystery crate', pitch: 'Fell off something. We did not look, and neither should you.', effect: 'Could be anything', price: 240, vendor: 'finders_keepers', rating: 3.4, review: 'it was ticking. it was a clock. nice clock', minRep: 0 }
];
export type FavourId = 'cooler' | 'record' | 'followers' | 'tip';
export type ParcelId = 'pills' | 'sandwich' | 'crate';

export const getListing = (id: string) => LISTINGS.find((l) => l.id === id) ?? null;

export const COOLER_HEAT = -40;
export const FOLLOWERS_BOUGHT = 400;
export const PILLS_FATIGUE = -60;
export const SANDWICH_HUNGER = -45;

// ── Parcels ──

/** Where parcels are left: places people come and go. */
export const DROP_PLACES: readonly { locationId: string; spot: string }[] = [
	{ locationId: 'park', spot: 'taped under the third bench from the pond' },
	{ locationId: 'gym', spot: 'in locker 31, which has no lock and no owner' },
	{ locationId: 'ramen', spot: 'behind the vending machine that only sells one drink' },
	{ locationId: 'bar', spot: 'in the cistern of the second toilet' },
	{ locationId: 'market', spot: 'in the freezer, under the peas nobody buys' },
	{ locationId: 'cafe', spot: 'inside the board game with the missing pieces' }
];
/** Hours until it's there. */
export const DROP_HOURS = { min: 4, max: 18 } as const;
export const PICKUP_MINUTES = 10;
/** Chance the parcel never comes, for a one-star seller (a five-star one always delivers). */
const RIPOFF_CHANCE = 0.4;
export const ripoffChance = (rating: number) => ((5 - rating) / 4) * RIPOFF_CHANCE;

export interface CrateFind {
	text: string;
	/** What it's worth to a fence, in VEIL. */
	veil?: number;
	heat?: number;
	notoriety?: number;
	supply?: SupplyId;
}
export const CRATE_FINDS: readonly CrateFind[] = [
	{ text: 'Eleven left shoes, all designer. Somewhere out there is a man with the other eleven. He pays well.', veil: 520 },
	{ text: 'A garden gnome with a police evidence tag round its neck. You sell the gnome. You do not ask about the gnome.', veil: 310, heat: 6 },
	{ text: 'A phone. It rings while you are holding it. A voice says "good, you have it", and money arrives.', veil: 900, heat: 8 },
	{ text: 'Another crate. In it, a smaller crate. In it, a note: "thank you for your business".' },
	{ text: 'Forty copies of the same novel, by the seller, signed.', veil: 15 },
	{ text: 'A working clock, stopped at the exact time you opened it.', veil: 180 },
	{ text: 'A USB stick in a sock. Somebody else\'s zero-day, still warm.', supply: 'zeroday' },
	{ text: 'A trophy: "Regional Champion 1996". Nobody knows of what. People in the wrong bars start nodding at you.', veil: 60, notoriety: 4 },
	{ text: 'Smoke, both kinds. You keep the one on the disk.', supply: 'smoke' },
	{ text: 'A very expensive painting of a very ugly dog. A collector writes to you within the hour. He is crying.', veil: 1500, heat: 4 },
	{ text: 'Bees.' }
];

// ── Selling what you took ──

const BUYERS: Record<LootKind, readonly string[]> = {
	secret: ['whisper_gallery', 'mrs_pry', 'the_column'],
	dump: ['bulk_barn', 'numbers_station', 'quiet_ledger'],
	paper: ['paper_moth', 'the_archivist', 'curio']
};
/** Who's buying a kind of loot on a day, and how keenly (times its worth). */
export function demand(gameId: number, day: number, kind: LootKind): { buyer: string; times: number } {
	const rand = seeded('undertow-demand', gameId, day, kind);
	const buyers = BUYERS[kind];
	return { times: Math.round((0.7 + rand() * 0.7) * 100) / 100, buyer: buyers[Math.floor(rand() * buyers.length)] };
}
export const salePrice = (gameId: number, day: number, kind: LootKind, value: number) => Math.round(value * demand(gameId, day, kind).times);

// ── Jobs ──

export interface Job {
	/** What the client writes. `{target}` is filled in. */
	brief: string;
	/** What it's called on the machine, for the terminal. */
	file: string;
	/** What it says once it's paid. */
	after: string;
}
const MARK_JOBS: readonly Job[] = [
	{ brief: 'I want the customer list from {target}. All of it. I used to be on it, and I want to know who took my place.', file: 'copy customer_list.db', after: 'The client found their name crossed out, twice.' },
	{ brief: 'Leave this file on the server at {target}. Don\'t open it. It isn\'t dangerous. It is a love letter, and I am a coward.', file: 'plant for_her.txt', after: 'She read it. She has questions. So does her husband.' },
	{ brief: 'There is a debt on the books at {target} with my mother\'s name on it. Make it nobody\'s.', file: 'erase account_7719', after: 'The client\'s mother has bought a hat.' },
	{ brief: '{target} fired me by automated email. I would like the automated email to fire everyone.', file: 'run you_are_all_fired.sh', after: 'For nine minutes nobody worked there. Productivity went up.' },
	{ brief: 'Swap the hold music at {target} for the attached. It is only my band. We are not even bad.', file: 'plant hold_music.wav', after: 'Average call length has doubled. The band has a manager now.' },
	{ brief: '{target} says it lost my records. It didn\'t. Bring me the backup, and what it says about March.', file: 'copy records_march.bak', after: 'The client read about March, and has asked not to be contacted again.' }
];
const PERSON_JOBS: readonly Job[] = [
	{ brief: 'I need everything on {target}\'s phone. I\'m not going to say who I am. They\'d know why.', file: 'mirror phone', after: 'Somebody out there now knows {target} very well.' },
	{ brief: '{target} has a photo of me. One photo. I want to know they still have it, and then I want them not to.', file: 'erase one photo', after: 'It was still there. They\'d made it a favourite.' },
	{ brief: 'Copy {target}\'s messages. I think they are planning something. It\'s my birthday soon, so it could be that.', file: 'copy messages', after: 'It was the birthday. The client feels terrible.' }
];

export interface JobOffer {
	id: string;
	client: string;
	/** A mark, or someone you know. */
	markId: string | null;
	characterId: number | null;
	target: string;
	tier: Tier;
	brief: string;
	file: string;
	after: string;
	reward: number;
	/** The last day it can be done. */
	dueDay: number;
}
const CLIENTS = ['anon_4417', 'a_friend', 'moth', 'the_neighbour', 'mr_nobody', 'lighthouse', 'second_wife', 'quietly', 'red_umbrella'];
const JOB_PAY: Record<Tier, readonly [number, number]> = { 1: [100, 170], 2: [270, 450], 3: [660, 1080] };
/** Offers change over every this many days. */
const OFFER_DAYS = 2;
export const JOB_DAYS = 3;
/** How often one of the offers is about someone you know. */
const PERSON_JOB_CHANCE = 0.5;

/** The jobs going now: one a tier, and now and then one about someone you know. */
export function jobOffers(gameId: number, day: number, known: readonly { id: number; name: string; tier: Tier }[]): JobOffer[] {
	const batch = Math.floor((day - 1) / OFFER_DAYS);
	const rand = seeded('undertow-jobs', gameId, batch);
	const one = <T>(items: readonly T[]) => items[Math.floor(rand() * items.length)];
	const pay = (tier: Tier) => Math.round((JOB_PAY[tier][0] + rand() * (JOB_PAY[tier][1] - JOB_PAY[tier][0])) / 10) * 10;
	const dueDay = batch * OFFER_DAYS + OFFER_DAYS + JOB_DAYS;
	// No two in a batch from the same client, or for the same reason
	const drawn = <T>(items: readonly T[], used: T[]) => {
		const item = one(items.filter((i) => !used.includes(i)));
		used.push(item);
		return item;
	};
	const clients: (typeof CLIENTS)[number][] = [];
	const reasons: (typeof MARK_JOBS)[number][] = [];
	const offers: JobOffer[] = ([1, 2, 3] as const).map((tier) => {
		const mark = one(MARKS.filter((m) => m.tier === tier));
		const job = drawn(MARK_JOBS, reasons);
		return { id: `${batch}:${tier}`, client: drawn(CLIENTS, clients), markId: mark.id, characterId: null, target: mark.name, tier, ...job, brief: job.brief.replace(/\{target\}/g, mark.name), reward: pay(tier), dueDay };
	});
	if (known.length > 0 && rand() < PERSON_JOB_CHANCE) {
		const who = one(known);
		const job = one(PERSON_JOBS);
		const fill = (text: string) => text.replace(/\{target\}/g, () => who.name);
		// Someone you know pays better: they're asking you for more than a hack
		offers.push({ id: `${batch}:p${who.id}`, client: drawn(CLIENTS, clients), markId: null, characterId: who.id, target: who.name, tier: who.tier, brief: fill(job.brief), file: job.file, after: fill(job.after), reward: Math.round(pay(who.tier) * 1.4), dueDay });
	}
	return offers;
}

// ── The insider ──

/** The stock that moves most by the next market close, and by how much. */
export function insiderTip(gameId: number, day: number, hour: number): { title: string; text: string } {
	const opens = nextOpen(STOCKS.find((s) => !s.allHours)!, day, hour);
	let close = hourIndex(opens.day, opens.hour);
	for (let n = 0; n < HOURS_PER_DAY; n++, close++) {
		const t = fromHourIndex(close);
		if (!marketOpen(STOCKS.find((s) => !s.allHours)!, t.day, t.hour)) break;
	}
	const now = hourIndex(day, hour);
	const moves = STOCKS.filter((s) => !s.allHours).map((stock) => {
		const { prices } = priceHistory(gameId, stock, close);
		return { stock, change: prices[close] / prices[now] - 1 };
	});
	const best = moves.reduce((a, b) => (Math.abs(b.change) > Math.abs(a.change) ? b : a));
	const when = fromHourIndex(close);
	return {
		title: `${best.stock.ticker}, by ${weekdayLabel(when.day)}'s close`,
		text: `${best.stock.name} (${best.stock.ticker}).\n${best.change >= 0 ? 'Up' : 'Down'}, about ${percentLabel(best.change)} from where it is now, by the close on ${weekdayLabel(when.day)}.\n\nYou didn't hear it from me. I don't have a voice. I have a headset and a lunch break.`
	};
}

// ── The board ──

export interface BoardPost {
	by: string;
	text: string;
	replies: { by: string; text: string }[];
}
const POSTS: readonly BoardPost[] = [
	{ by: 'pondlife', text: 'reminder that leeches are living things and should be spoken to kindly', replies: [{ by: 'old_marrow', text: 'they are software' }, { by: 'pondlife', text: 'so are you mate' }] },
	{ by: 'terry', text: 'hello. why do people keep tracing things to my house', replies: [{ by: 'terrys_friend', text: 'no idea Terry' }] },
	{ by: 'just_dave', text: 'back in stock: ham', replies: [{ by: 'wide_awake_ned', text: 'finally' }, { by: 'n0body', text: 'finally' }] },
	{ by: 'red_umbrella', text: 'got into a man\'s laptop last night. he had one file. it was a list of reasons to keep going. added two and left', replies: [{ by: 'soft_paws', text: 'who\'s cutting onions in here' }] },
	{ by: 'choirboy', text: 'PSA: if the watchdog has a name instead of a number, log off and move house', replies: [{ by: 'moth', text: 'what name' }, { by: 'choirboy', text: 'yours' }] },
	{ by: 'quiet_ledger', text: 'buying anything about the bridge. paying double. do not ask me on here', replies: [{ by: 'mrs_pry', text: 'what about the bridge' }, { by: 'quiet_ledger', text: 'I said not on here Linda' }] },
	{ by: 'desk_sergeant', text: 'whoever sent flowers to the evidence room: thank you. they are now evidence', replies: [] },
	{ by: 'conductor', text: 'some of you are routing through my mum\'s baby monitor again. she says hello. she says you sound tired', replies: [{ by: 'anon_4417', text: 'tell her I am' }] },
	{ by: 'finders_keepers', text: 'NO REFUNDS on the bees', replies: [{ by: 'curio', text: 'I didn\'t want a refund. I wanted a warning' }] },
	{ by: 'lighthouse', text: 'day 400 of hacking my own bank to check my balance because I forgot the password', replies: [{ by: 'form_27b', text: 'you can reset it' }, { by: 'lighthouse', text: 'and lose the thrill?' }] },
	{ by: 'numbers_station', text: '7 7 4 1 9', replies: [{ by: 'numbers_station', text: 'sorry wrong window' }] },
	{ by: 'the_assistant', text: 'he called me Karen again today. my name is not Karen. sell everything', replies: [{ by: 'quiet_ledger', text: 'sold' }] }
];
const POSTS_A_DAY = 4;

/** What people do when they hear about your work. `{you}` and `{mark}` are filled in. */
const ABOUT_YOU: readonly BoardPost[] = [
	{ by: 'moth', text: 'so who did {mark}? that was clean', replies: [{ by: 'n0body', text: '{you}' }, { by: 'moth', text: 'who\'s {you}' }, { by: 'n0body', text: 'exactly' }] },
	{ by: 'old_marrow', text: '{mark} got turned over. in my day we knocked first', replies: [{ by: 'choirboy', text: 'heard it was {you}' }, { by: 'old_marrow', text: 'polite one, that {you}. shuts the door after' }] },
	{ by: 'mrs_pry', text: 'anyone else reading what came out of {mark}?? I had to sit down', replies: [{ by: 'curio', text: '{you} has a gift' }] }
];

/** Today's threads, the one about your latest mark first when there is one. */
export function boardToday(gameId: number, day: number, you: { handle: string; mark: string | null; day: number | null }): BoardPost[] {
	const rand = seeded('undertow-board', gameId, day);
	const posts = POSTS.map((post) => ({ post, order: rand() }))
		.sort((a, b) => a.order - b.order)
		.slice(0, POSTS_A_DAY)
		.map((p) => p.post);
	if (you.mark === null || you.day === null || day - you.day >= DAYS_PER_WEEK) return posts;
	const fill = (text: string) => text.replace(/\{you\}/g, () => you.handle).replace(/\{mark\}/g, () => you.mark!);
	const about = ABOUT_YOU[Math.floor(seeded('undertow-you', gameId, you.day, you.mark)() * ABOUT_YOU.length)];
	return [{ by: about.by, text: fill(about.text), replies: about.replies.map((r) => ({ by: fill(r.by), text: fill(r.text) })) }, ...posts];
}

