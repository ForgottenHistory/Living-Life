/**
 * Your email: letters from the firms you deal with, work and odd offers worth
 * answering, newsletters, and a great deal of spam. Authored data and pure
 * helpers, shared by client and server; `mailService` runs it.
 *
 * - **Notices** (NOTICES) are written from the life's feed: rent, the bank,
 *   work, dividends. A new one is a line of data matching a feed kind.
 * - **Everything else** (MAILS) arrives about MAILS_PER_DAY a game day.
 *   A new mail is only data; ids are stored, so don't change one.
 * - **Telling real from fake is the player's job.** The rules never bend:
 *   a genuine mail uses your name, never asks you to pay, and comes from an
 *   address ending in GENUINE_DOMAIN. A phishing mail breaks at least two of
 *   those. The server never says which is which (`mailService.view`).
 */
import type { Game } from '$lib/server/db/schema';
import { getLocation, openThrough } from './city';
import { DAYS_PER_WEEK, MINUTES_PER_DAY, MINUTES_PER_HOUR, timeLabel, weekdayLabel } from './clock';
import { getComputer } from './computer';
import { upcomingEvents } from './events';
import { CAREERS, absMinutes, getCareer, isWorkday, jobAtRank, jobFor, nextRank, promotionNeeds, type Job } from './jobs';
import { formatMoney } from './money';
import { skillLevels, type SkillId } from './skills';
import { STOCKS, hourIndex, percentLabel, priceHistory } from './stocks';

/** Mails a game day besides the notices, on average. */
export const MAILS_PER_DAY = 3;

/** Real firms in the city write from here; the fakes only look like it. */
export const GENUINE_DOMAIN = '.city';

/** The share of each sort the spam filter catches. It gets a few real offers wrong. */
export const FILTERED: Record<MailKind, number> = {
	job: 0.05,
	brand: 0.05,
	recruiter: 0.05,
	survey: 0.05,
	windfall: 0.3,
	letter: 0,
	ad: 0.65,
	phish: 0.3
};

/** How often each sort comes, against the others. */
export const MAIL_WEIGHTS: Record<MailKind, number> = {
	job: 26,
	brand: 6,
	recruiter: 4,
	survey: 7,
	windfall: 5,
	letter: 10,
	ad: 20,
	phish: 15
};

/** Logic experience for reporting a phishing mail. */
export const REPORT_XP = 6;

/** Days you have to answer an offer with no date of its own. */
export const ANSWER_DAYS = 3;

/** Minutes after its start that you can still turn up for a job. */
export const JOB_LATE_MINUTES = 60;

/** Your standing when you say yes to a job and don't turn up. */
export const NO_SHOW_STANDING = -2;

export type MailKind = 'job' | 'brand' | 'recruiter' | 'survey' | 'windfall' | 'letter' | 'ad' | 'phish';
/** 'gone': emptied out of the trash, and never shown again. */
export type MailFolder = 'inbox' | 'spam' | 'trash' | 'gone';
/**
 * Where a mail that wants something stands ('none': it doesn't). 'open': yours
 * to answer; 'accepted': a job you've said yes to; 'missed': one you let down.
 */
export type MailState = 'none' | 'open' | 'accepted' | 'done' | 'declined' | 'expired' | 'missed' | 'reported';

/** What a job by email takes and pays. */
export interface MailJob {
	/** Where you turn up; null for work on your own computer, any time before it's due. */
	locationId: string | null;
	/** The hour it starts (at a place). */
	hour?: number;
	minutes: number;
	skill?: SkillId;
	/** They only write to people at this level or better. */
	minLevel?: number;
	basePay: number;
	payPerLevel?: number;
	xp?: number;
	/** For the time-passing screen. */
	label: string;
}

export interface MailDef {
	id: string;
	kind: MailKind;
	from: string;
	address: string;
	subject: string;
	/** Paragraphs. {name}, {city}, and whatever `fill` or the job adds. */
	body: string;
	/** Who gets it. */
	when?: (game: Game) => boolean;
	/** Extra words for the body and subject; null when it has nothing to say today. */
	fill?: (game: Game) => Record<string, string> | null;
	job?: MailJob;
	/** Brand deals: what goes up on your Lens. */
	caption?: string;
	/** Windfalls: what they send you. */
	pays?: { min: number; max: number };
	/** Windfalls and phishing: the button. */
	button?: string;
	/** Phishing: a "fee" taken at once, before the card is skimmed. */
	fee?: number;
	/** Phishing: what the bank calls it afterwards. */
	con?: string;
	/** Comes at most once in a life. */
	once?: boolean;
}

const level = (game: Game, id: SkillId) => skillLevels(game.skills)[id];

// ── Notices ──────────────────────────────────────────────────────────────────

const LETTINGS = { from: 'Keystone Lettings', address: 'lettings@keystone.city' };
const BANK = { from: 'Harbour Bank', address: 'hello@harbourbank.city' };
const BROKER = { from: 'Markets', address: 'broker@markets.city' };
const PEOPLE = { from: 'People & Payroll', address: 'staff@peopleandpayroll.city' };
const MIDDLEMAN = { from: 'Middleman', address: 'sellers@middleman.city' };

export const BANK_SENDER = BANK;

export interface MailNotice {
	id: string;
	/** The feed line it's written from: its kind, and what the text says. */
	kind: string;
	match: RegExp;
	from: string;
	address: string;
	subject: string;
	/** Before and after the feed's own words. */
	opening: string;
	closing: string;
}

/** The first that matches a feed line writes it up; a day's lines for one notice share a mail. */
export const NOTICES: readonly MailNotice[] = [
	{ id: 'rent-paid', kind: 'rent', match: /^Rent taken/, ...LETTINGS, subject: 'Rent received, thank you', opening: 'This is your receipt for the week.', closing: 'No reply needed. Please remember that the bins go out on Tuesdays.' },
	{ id: 'rent-late', kind: 'rent', match: /^Couldn't pay/, ...LETTINGS, subject: 'Your rent is overdue', opening: "We tried to collect this week's rent and it didn't go through.", closing: "If something's wrong, talk to us. We're nicer before the letters start." },
	{ id: 'evicted', kind: 'home', match: /^Evicted/, ...LETTINGS, subject: 'Notice of eviction', opening: 'We are writing to confirm the end of your tenancy.', closing: 'You can rent from us again once the balance is settled.' },
	{ id: 'lease', kind: 'home', match: /^Signed a lease/, ...LETTINGS, subject: 'Welcome to your new home', opening: 'Congratulations, and thank you for choosing Keystone.', closing: 'The boiler makes a noise. It has always made the noise. Enjoy your new home.' },
	{ id: 'fired', kind: 'career', match: /^Fired/, ...PEOPLE, subject: 'Your employment has ended', opening: "We're sorry to be writing with this news.", closing: 'Please return your locker key. We wish you well.' },
	{ id: 'missed-shift', kind: 'career', match: /^Missed/, ...PEOPLE, subject: 'We missed you at work', opening: "You were on the rota and we didn't see you.", closing: "If you were unwell, we hope you're feeling better." },
	{ id: 'promoted', kind: 'career', match: /^Promoted/, ...PEOPLE, subject: 'Congratulations on your promotion', opening: "It's official, and very well deserved.", closing: 'Your new name badge is in the post.' },
	{ id: 'interest', kind: 'bank', match: /./, ...BANK, subject: 'Your savings this week', opening: "Here's what your savings did.", closing: 'We will never ask for your password by email.' },
	{ id: 'credit', kind: 'credit', match: /^(Credit line payment|Missed your|\d+ missed)/, ...BANK, subject: 'Your credit line', opening: "Here's where your credit line stands.", closing: 'You can pay it down at any time in Markets, under Credit.' },
	{ id: 'dividends', kind: 'market', match: /^Dividends/, ...BROKER, subject: 'Your dividends are in', opening: 'Some of the companies you own have shared the profits.', closing: 'The value of investments can go down as well as up. We have to say that.' },
	{ id: 'order', kind: 'market', match: / (filled: |was cancelled: )/, ...BROKER, subject: 'About your order', opening: 'An order you left with us has settled.', closing: 'Your orders and shares are in Markets.' },
	{ id: 'draw', kind: 'lottery', match: /./, from: 'City Lottery', address: 'draws@lottery.city', subject: 'Your lottery results', opening: 'The balls have dropped.', closing: 'Winnings are paid to you automatically. Please play responsibly.' },
	{ id: 'takings', kind: 'business', match: /last week: takings/, from: 'Pemberton & Co. Accountants', address: 'ledger@pemberton.city', subject: "Last week's figures", opening: 'Your books, up to and including Sunday.', closing: 'Do keep your receipts. All of them. Please.' },
	{ id: 'shop-week', kind: 'business', match: / this week: \d+ orders?, /, ...MIDDLEMAN, subject: 'Your shop this week', opening: "Here's how your shop did.", closing: 'Keep hustling! (We are required to be this cheerful.)' },
	{ id: 'shop-seized', kind: 'business', match: /^Customs opened/, ...MIDDLEMAN, subject: 'Your shop is frozen', opening: 'We have had a letter from customs. It was not a nice letter.', closing: "We don't ask our sellers questions. Customs does." },
	{ id: 'shop-stars', kind: 'business', match: /^Middleman took/, ...MIDDLEMAN, subject: 'Your shop has been taken down', opening: 'Our customers have spoken, mostly in capitals.', closing: 'Use the time to think about what you sell.' },
	{ id: 'property-rent', kind: 'property', match: /^Rent in/, from: 'Keystone Landlords', address: 'landlords@keystone.city', subject: 'Your rental income', opening: 'Your tenants have paid, and so have we.', closing: 'One of them has asked about a dog. We said we would ask you. We said no.' }
];

export function noticeFor(event: { kind: string; text: string }): MailNotice | null {
	return NOTICES.find((n) => n.kind === event.kind && n.match.test(event.text)) ?? null;
}

// ── What there is to say today ───────────────────────────────────────────────

/** The week's biggest mover on the market, for the market letter. */
function weeksMover(game: Game): Record<string, string> {
	const now = hourIndex(game.day, game.hour);
	const then = now - DAYS_PER_WEEK * 24;
	const moves = STOCKS.map((stock) => {
		const { prices } = priceHistory(game.id, stock, now);
		return { stock, change: prices[now] / prices[Math.max(0, then)] - 1 };
	}).sort((a, b) => b.change - a.change);
	const up = moves[0];
	const down = moves[moves.length - 1];
	return {
		up: `${up.stock.name} (${up.stock.ticker}), ${percentLabel(up.change)}`,
		down: `${down.stock.name} (${down.stock.ticker}), ${percentLabel(down.change)}`,
		about: up.stock.blurb
	};
}

function whatsOn(game: Game): Record<string, string> | null {
	const events = upcomingEvents(game.day, game.hour, DAYS_PER_WEEK).filter((e) => !e.live);
	if (events.length === 0) return null;
	return {
		events: events
			.map((e) => `• ${e.event.name}: ${weekdayLabel(e.day)}, ${timeLabel(e.event.start)}, ${getLocation(e.event.locationId).name}`)
			.join('\n')
	};
}

function nextStep(game: Game): Record<string, string> | null {
	const career = getCareer(game.jobId);
	const next = career ? nextRank(career, game.jobRank) : null;
	if (!next) return null;
	return {
		title: next.title,
		wage: formatMoney(next.hourlyPay),
		needs: promotionNeeds(game)
			.map((n) => `• ${n.label}: ${n.have} of ${n.need}${n.met ? ' (done)' : ''}`)
			.join('\n')
	};
}

/**
 * The job a recruiter would put you up for: another career than yours, paying
 * more than you make now. They get you in one rung below the best your skills
 * qualify you for, so the ladder still has something left. Null if there's none.
 */
export function recruiterOffer(game: Game, random: () => number = Math.random): Job | null {
	const levels = skillLevels(game.skills);
	const pay = jobFor(game)?.hourlyPay ?? 0;
	const offers: Job[] = [];
	for (const career of CAREERS) {
		if (career.id === game.jobId) continue;
		let best = 0;
		career.ranks.forEach((rank, i) => {
			const needs = Object.entries(rank.requires?.skills ?? {}) as [SkillId, number][];
			if (i === best + 1 && needs.every(([id, need]) => levels[id] >= need)) best = i;
		});
		const rank = best - 1;
		if (rank < 1) continue;
		const job = jobAtRank(career, rank);
		if (job.hourlyPay > pay) offers.push(job);
	}
	return offers.length > 0 ? offers[Math.floor(random() * offers.length)] : null;
}

// ── The mails ────────────────────────────────────────────────────────────────

export const MAILS: readonly MailDef[] = [
	// ---- Work: somewhere to be
	{
		id: 'job-tasting', kind: 'job', from: 'Marta at Corner Café', address: 'marta@cornercafe.city',
		subject: 'Would you taste some cakes for us?',
		body: "Hi {name},\n\nWe're changing the cake counter and the staff can't be trusted any more, they like everything. Could you come and taste nine cakes and be honest about them?\n\nIt's {when} at {place}. It takes about an hour and we pay {pay}.\n\nCome hungry.\nMarta",
		job: { locationId: 'cafe', hour: 11, minutes: 60, basePay: 40, label: 'Tasting nine cakes…' }
	},
	{
		id: 'job-extra', kind: 'job', from: 'Bluebird Casting', address: 'extras@bluebirdcasting.city',
		subject: 'Extras wanted: "The Long Goodbye Kiss"',
		body: "Hi {name},\n\nWe're shooting in {place}, {when}, and need people to walk past two actors having an argument. You would be Passer-by 6.\n\nThree hours, {pay}, no lines. Please don't look at the camera, wave at the camera, or bring a sign.\n\nBluebird Casting",
		job: { locationId: 'park', hour: 13, minutes: 180, basePay: 95, skill: 'charisma', payPerLevel: 3, xp: 6, label: 'Walking past, again, from the top…' }
	},
	{
		id: 'job-focus-group', kind: 'job', from: 'Clearview Research', address: 'panels@clearview.city',
		subject: 'Paid focus group, 90 minutes',
		body: "Hello {name},\n\nYou match a group we'd like to hear from. We can't say what it's about beforehand. (It's yoghurt.)\n\nWhere: {place}\nWhen: {when}\nPaid: {pay}, on the day\n\nThere will be biscuits.\nClearview Research",
		job: { locationId: 'office', hour: 10, minutes: 90, basePay: 60, label: 'Having opinions about yoghurt…' }
	},
	{
		id: 'job-demo', kind: 'job', from: 'FreshWay Events', address: 'events@freshway.city',
		subject: 'Cheese demonstrator needed',
		body: "Hi {name},\n\nOur usual cheese person has quit over the hat. We need someone friendly to hand out cubes of cheese at {place}, {when}, for two hours.\n\nIt pays {pay}. The hat is optional now.\n\nFreshWay Events",
		job: { locationId: 'market', hour: 16, minutes: 120, skill: 'charisma', minLevel: 1, basePay: 48, payPerLevel: 6, xp: 8, label: 'Offering cheese to strangers…' }
	},
	{
		id: 'job-quiz-host', kind: 'job', from: 'The Low Light', address: 'bookings@lowlight.city',
		subject: 'Can you host a quiz?',
		body: "{name},\n\nA works party booked our back room for a quiz and our host has lost his voice. You talk well, people say.\n\n{when}, two hours, {pay} cash at the end. The questions are written. Just don't let accounts argue about round four.\n\nThe Low Light",
		job: { locationId: 'bar', hour: 19, minutes: 120, skill: 'charisma', minLevel: 3, basePay: 65, payPerLevel: 10, xp: 12, label: 'Refereeing round four…' }
	},
	{
		id: 'job-shoot', kind: 'job', from: 'Tempo Sportswear', address: 'studio@temposport.city',
		subject: 'You, some leggings and a camera',
		body: "Hi {name},\n\nWe shoot our new range with people who really train. Two hours at {place}, {when}. You lift things, we take pictures, you look as if it's easy.\n\nThe fee is {pay}.\n\nTempo Studio",
		job: { locationId: 'gym', hour: 15, minutes: 120, skill: 'fitness', minLevel: 3, basePay: 75, payPerLevel: 11, xp: 10, label: 'Holding a plank for the light…' }
	},
	{
		id: 'job-cook', kind: 'job', from: 'Noodle Lantern', address: 'kitchen@noodlelantern.city',
		subject: 'Short one cook',
		body: "{name},\n\nMy second cook is at a wedding. His own, he says. I have a full book {when} and I hear you can hold a knife.\n\nThree hours on the line, {pay}, and you eat after.\n\nChef, {place}",
		job: { locationId: 'ramen', hour: 17, minutes: 180, skill: 'cooking', minLevel: 3, basePay: 85, payPerLevel: 12, xp: 16, label: 'Forty bowls and counting…' }
	},
	{
		id: 'job-tutor', kind: 'job', from: 'Riverside Community College', address: 'tutoring@riverside.city',
		subject: 'Exam tutor for one afternoon',
		body: "Dear {name},\n\nTwelve students sit their statistics exam next week and are, in their words, \"cooked\". Could you take a revision session?\n\n{when}, two hours, at {place}. We can offer {pay}.\n\nWith gratitude,\nThe Maths Department",
		job: { locationId: 'college', hour: 14, minutes: 120, skill: 'logic', minLevel: 4, basePay: 80, payPerLevel: 12, xp: 14, label: 'Explaining it one more time…' }
	},
	{
		id: 'job-window', kind: 'job', from: 'Thread & Needle', address: 'shop@threadandneedle.city',
		subject: 'Our window is boring',
		body: "Hello {name},\n\nA child pressed her face to our window yesterday and said \"boring\". She was right. Would you design us a new one? You have an eye.\n\n{when}, two and a half hours, {pay}. We have mannequins, ribbon and one stuffed heron.\n\nThread & Needle",
		job: { locationId: 'boutique', hour: 11, minutes: 150, skill: 'creativity', minLevel: 3, basePay: 85, payPerLevel: 12, xp: 14, label: 'Finding a place for the heron…' }
	},
	{
		id: 'job-live-paint', kind: 'job', from: 'The Brass Monkey', address: 'events@brassmonkey.city',
		subject: 'Paint something while people dance',
		body: "Hi {name},\n\nWe want an artist on the side stage {when}, painting live. Big canvas, UV paint, two hours. It doesn't have to be good, it has to glow.\n\n(It should be a bit good.)\n\n{pay}, and your name on the door.\nThe Brass Monkey",
		job: { locationId: 'club', hour: 21, minutes: 120, skill: 'creativity', minLevel: 5, basePay: 110, payPerLevel: 14, xp: 16, label: 'Painting in the dark, on purpose…' }
	},
	{
		id: 'job-security', kind: 'job', from: 'Halden Event Staff', address: 'rota@halden.city',
		subject: 'Someone sturdy for the park concert',
		body: "Hi {name},\n\nBrass band in {place}, {when}, three hours. We need someone who looks like they could stop a person climbing the bandstand. You wouldn't have to. It's mostly the looking.\n\n{pay} for the shift.\n\nHalden Event Staff",
		job: { locationId: 'park', hour: 17, minutes: 180, skill: 'strength', minLevel: 2, basePay: 90, payPerLevel: 10, xp: 8, label: 'Standing near a bandstand, sturdily…' }
	},

	// ---- Work: on your own computer
	{
		id: 'job-spreadsheet', kind: 'job', from: 'Ola, Parkside Allotments', address: 'ola@parksideallotments.city',
		subject: 'Our spreadsheet has eaten the waiting list',
		body: "Dear {name},\n\nThe allotment waiting list is one spreadsheet that four people have \"improved\". It now says that Mr Dunn has waited since the year 4021.\n\nCould you untangle it by {due}? About an hour and a half of work, and the committee has voted to pay you {pay}.\n\nOla (secretary)",
		job: { locationId: null, minutes: 90, skill: 'logic', minLevel: 1, basePay: 38, payPerLevel: 7, xp: 9, label: 'Rescuing the waiting list…' }
	},
	{
		id: 'job-speech', kind: 'job', from: 'Theo Lindqvist', address: 'theo.lindqvist@postbox.city',
		subject: 'best man speech, slightly desperate',
		body: "hi {name},\n\nsomeone said you write. my brother gets married soon and all I have is one story, and it's the one about the canoe, which I'm not allowed to tell.\n\ncould you write me five minutes that make people laugh and then cry? needed by {due}. I can pay {pay}.\n\ntheo",
		job: { locationId: null, minutes: 90, skill: 'creativity', minLevel: 2, basePay: 45, payPerLevel: 8, xp: 10, label: 'Writing around the canoe…' }
	},
	{
		id: 'job-recipes', kind: 'job', from: 'City Courier, Food Desk', address: 'food@citycourier.city',
		subject: 'Recipe column: we need a stand-in',
		body: "Hi {name},\n\nOur columnist has gone to find himself. Could you write this week's page: three weeknight dinners, tested, no foam?\n\nWe'd need it by {due}. The fee is {pay}.\n\nThe Food Desk",
		job: { locationId: null, minutes: 120, skill: 'cooking', minLevel: 2, basePay: 50, payPerLevel: 9, xp: 12, label: 'Testing the third dinner…' }
	},
	{
		id: 'job-logo', kind: 'job', from: 'Bark & Ride Dog Taxis', address: 'woof@barkandride.city',
		subject: 'Logo for a dog taxi',
		body: "Hello {name}!\n\nWe drive dogs. We need a logo with a dog AND a taxi that doesn't look like the dog is driving. Our nephew tried. The dog is driving.\n\nBy {due}, please. We have {pay} set aside.\n\nBark & Ride",
		job: { locationId: null, minutes: 120, skill: 'creativity', minLevel: 4, basePay: 75, payPerLevel: 11, xp: 14, label: 'Making sure the dog is not driving…' }
	},
	{
		id: 'job-pentest', kind: 'job', from: 'Circuit & Byte', address: 'owner@circuitandbyte.city',
		subject: 'Please break into our web shop (we mean it)',
		body: "{name},\n\nThis is a real request, with the owner's permission: me. Have a go at our web shop and write down how you got in, before someone less polite does.\n\nReport by {due}. I'll pay {pay}, and I won't ask how you learned.\n\nCircuit & Byte",
		job: { locationId: null, minutes: 150, skill: 'hacking', minLevel: 2, basePay: 90, payPerLevel: 16, xp: 16, label: 'Breaking in, by invitation…' }
	},

	// ---- Brand deals, once Lens knows you
	{
		id: 'brand-candle', kind: 'brand', from: 'Wick & Wonder', address: 'hello@wickandwonder.city',
		subject: 'A small paid thing on Lens?',
		body: "Hi {name},\n\nWe love your Lens. We make candles that smell of places (this one is \"Library, Raining\") and we'd like {followers} people to know.\n\nSay yes and one post goes up with our words. We'll pay {pay}.\n\nWick & Wonder",
		caption: 'My flat now smells of Library, Raining by Wick & Wonder and I may never leave it again #ad',
		when: (game) => game.followers >= 100
	},
	{
		id: 'brand-drink', kind: 'brand', from: 'VOLT Energy', address: 'collabs@volt.city',
		subject: 'COLLAB?? ⚡',
		body: "{name}!! ⚡\n\nHuge fans. One post about VOLT Midnight Mango on your Lens, {pay} straight to you. We've written the caption so you don't have to feel anything.\n\nTeam VOLT",
		caption: 'Midnight Mango VOLT got me through today and most of tomorrow ⚡ #ad',
		when: (game) => game.followers >= 400
	},
	{
		id: 'brand-watch', kind: 'brand', from: 'Aldous & Finch', address: 'press@aldousfinch.city',
		subject: 'A partnership, if you will',
		body: "Dear {name},\n\nAldous & Finch have made watches since before there was much to be late for. We should like to be seen on an account of your standing.\n\nOne post, worded by us. Our fee to you is {pay}.\n\nWith regards,\nAldous & Finch",
		caption: 'Some things are worth being on time for. Wearing Aldous & Finch today #ad',
		when: (game) => game.followers >= 2000
	},

	// ---- Recruiters
	{
		id: 'recruiter', kind: 'recruiter', from: 'Imogen Vale, Vale & Partners', address: 'imogen@valepartners.city',
		subject: '{title}: I thought of you',
		body: "Hi {name},\n\nI'll be brief. {place} is looking for a {title} and has asked me not to advertise it. The pay is {wage} an hour, {days}, {shift}.\n\nYou'd skip the bottom of the ladder. Say yes by {due} and it's yours{instead}.\n\nImogen Vale"
	},

	// ---- Surveys
	{
		id: 'survey-pens', kind: 'survey', from: 'Clearview Research', address: 'surveys@clearview.city',
		subject: '20 minutes of questions about pens',
		body: "Hello {name},\n\nWe'd value your views on pens. There are sixty-one questions. Some of them are the same question.\n\nIt takes about 20 minutes and pays {pay}.\n\nClearview Research",
		job: { locationId: null, minutes: 20, basePay: 6, label: 'Ranking pens from 1 to 7…' }
	},
	{
		id: 'survey-transit', kind: 'survey', from: '{city} Transit', address: 'yoursay@transit.city',
		subject: 'How was your journey?',
		body: "Dear {name},\n\nTell us how you get around {city}. Half an hour of your time, and we'll pay {pay} for it. Your answers go straight to the people who decide about the buses.\n\nThey have been asked to read them.\n\n{city} Transit",
		job: { locationId: null, minutes: 30, basePay: 9, label: 'Describing the bus…' }
	},
	{
		id: 'survey-dreams', kind: 'survey', from: 'Riverside Sleep Lab', address: 'sleeplab@riverside.city',
		subject: 'Tell us about your dreams (paid)',
		body: "Dear {name},\n\nWe study what people in {city} dream about. So far it's mostly teeth.\n\nThe form takes 25 minutes and pays {pay}. Please don't make up a better dream.\n\nRiverside Sleep Lab",
		job: { locationId: null, minutes: 25, basePay: 8, label: 'Writing down the one with the teeth…' }
	},

	// ---- Real money that looks like a scam
	{
		id: 'windfall-settlement', kind: 'windfall', from: 'Mercer Settlements', address: 'claims@mercersettlements.city',
		subject: 'You may be owed money (kettle)',
		body: "Dear {name},\n\nBetween certain dates you owned a HeatPro kettle. The kettle's whistle was found to be \"distressing\", and the makers have settled.\n\nYour share is {pay}. There is nothing to pay and nothing to sign. Confirm that you'd like it and we'll send it on.\n\nMercer Settlements",
		pays: { min: 40, max: 160 }, button: 'Claim my share'
	},
	{
		id: 'windfall-deposit', kind: 'windfall', from: 'Deposit Protection Office', address: 'returns@depositoffice.city',
		subject: 'An old deposit in your name',
		body: "Dear {name},\n\nWhile clearing a cupboard, we found a tenancy deposit of {pay} in your name that was never returned. We apologise for the cupboard.\n\nThere's no fee. Tell us you want it back and it will reach you within two days.\n\nDeposit Protection Office",
		pays: { min: 80, max: 260 }, button: 'Return my deposit'
	},
	{
		id: 'windfall-overcharge', kind: 'windfall', from: '{city} Water', address: 'billing@water.city',
		subject: 'We charged you for a swimming pool',
		body: "Dear {name},\n\nOur records had you down as owning a swimming pool. You do not own a swimming pool. We are refunding {pay}.\n\nConfirm below and it's on its way.\n\n{city} Water",
		pays: { min: 30, max: 110 }, button: 'Confirm: no pool'
	},
	{
		id: 'windfall-aunt', kind: 'windfall', from: 'Oakes & Daughter, Solicitors', address: 'probate@oakesanddaughter.city',
		subject: 'The estate of Miss Winifred Hale',
		body: "Dear {name},\n\nWe act for the estate of your great-aunt Winifred, whom we understand you met once, at a christening. You were kind about her hat. She remembered it.\n\nShe has left you {pay}. There are no costs to you. Please confirm that you accept.\n\nOakes & Daughter",
		pays: { min: 900, max: 2200 }, button: 'Accept the bequest', once: true
	},
	{
		id: 'windfall-prince', kind: 'windfall', from: 'H.R.H. Prince Adewale', address: 'office@princeadewale.city',
		subject: 'I am a prince and I need your help',
		body: "Dear {name},\n\nI am a real prince. I know how this sounds. I have written to four hundred people and all of them have reported me.\n\nI only need one person in {city} to accept a gift of {pay} so that my accountant can close a file. I don't want your bank details. I don't want a fee. I am so tired.\n\nAdewale",
		pays: { min: 2500, max: 4000 }, button: 'Accept the gift', once: true
	},

	// ---- Newsletters
	{
		id: 'letter-whats-on', kind: 'letter', from: "What's On {city}", address: 'weekly@whatson.city',
		subject: 'Seven days in {city}',
		body: "Hello {name},\n\nThe week ahead:\n\n{events}\n\nSee you out there. Wear something you can stand in.",
		fill: whatsOn
	},
	{
		id: 'letter-market', kind: 'letter', from: 'The Closing Bell', address: 'editor@closingbell.city',
		subject: 'The week in shares',
		body: "Good day {name},\n\nBest of the week: {up}. {about}\n\nWorst of the week: {down}. Our thoughts are with the holders.\n\nThis is what happened, not what will. If we knew that, we wouldn't be writing a newsletter.",
		fill: weeksMover
	},
	{
		id: 'letter-career', kind: 'letter', from: 'People & Payroll', address: 'staff@peopleandpayroll.city',
		subject: 'Your next step: {title}',
		body: "Hi {name},\n\nOnce in a while we remind everyone what's above them. For you that's {title}, at {wage} an hour. Here's where you stand:\n\n{needs}\n\nKeep it up.",
		fill: nextStep
	},
	{
		id: 'letter-college', kind: 'letter', from: 'Riverside Community College', address: 'news@riverside.city',
		subject: 'It is never too late (we close at 22:00)',
		body: "Dear {name},\n\nOur night classes are open to anyone with an evening and a pencil. Last term a retired plumber learned to code and has automated his wife's calendar. She has asked us to stop him.\n\nCome by the college to see what's running.",
	},
	{
		id: 'letter-freshway', kind: 'letter', from: 'FreshWay', address: 'club@freshway.city',
		subject: 'This week: turnips, sadly',
		body: "Hi {name},\n\nWe ordered too many turnips. We won't say how many. Please think of us, and of turnips.\n\nCook at home this week. It's cheaper, and it uses up turnips.\n\nYour friends at FreshWay",
	},
	{
		id: 'letter-gym', kind: 'letter', from: 'City Gym', address: 'team@citygym.city',
		subject: 'The rowing machine asked about you',
		body: "{name},\n\nWe're not saying it's been a while. The rowing machine is.\n\nWe're open day and night, so there's no good excuse, though we've enjoyed the ones we've been sent.\n\nCity Gym",
	},

	// ---- Junk
	{ id: 'ad-mattress', kind: 'ad', from: 'MATTRESS EMPEROR', address: 'deals@mattress-emperor.biz', subject: '🛏️ CLOSING DOWN SALE (year 6)', body: 'EVERYTHING MUST GO, AGAIN!!!\n\nOur closing down sale is now in its SIXTH YEAR. Mattresses from $99. Mattresses for $98. One mattress for $4, do not ask about the $4 mattress.\n\nTHE EMPEROR HAS SPOKEN' },
	{ id: 'ad-hair', kind: 'ad', from: 'Dr. Follicle', address: 'dr@follicle-miracle.info', subject: 'Barbers HATE this', body: 'Regrow a full head of hair in 9 days with one simple root vegetable.\n\nDoctors are baffled. Barbers are furious. The vegetable is unavailable for comment.\n\nSide effects may include hair elsewhere.' },
	{ id: 'ad-singles', kind: 'ad', from: 'Local Singles', address: 'match@hot-local-singles.biz', subject: '14 singles are standing within 2 miles of you', body: 'They are just standing there.\n\nFourteen of them. In a field, mostly. We thought you should know.\n\nCLICK HERE to find out what they want' },
	{ id: 'ad-stock-tip', kind: 'ad', from: 'WallStreetWolfe99', address: 'alerts@moonshot-picks.biz', subject: 'THIS STOCK WILL 100X BY FRIDAY', body: "I'm not supposed to be telling you this.\n\n{ticker}. That's all I'll say. {ticker}. Sell your car. My last 12 picks went up OR down.\n\nNot financial advice. Not advice. Barely an email.", fill: () => ({ ticker: STOCKS[Math.floor(Math.random() * STOCKS.length)].ticker }) },
	{ id: 'ad-chain', kind: 'ad', from: 'FWD: FWD: FWD: Brenda', address: 'brenda.k@oldmail.biz', subject: 'FWD: FWD: DO NOT DELETE!!! (real)', body: 'In 1983 a man deleted this letter. The NEXT DAY he stubbed his toe.\n\nSend this to 10 friends before midnight or a small ghost called Kevin will stand near your fridge.\n\nMy cousin did not send it on and she has Kevin now.' },
	{ id: 'ad-seo', kind: 'ad', from: 'Rank Rocket SEO', address: 'growth@rank-rocket.biz', subject: 'I found 47 problems with your website', body: "Hi Website Owner,\n\nI was looking at your website and noticed it is not number 1.\n\nI can make it number 1. If you don't have a website, that is problem 1 of 47.\n\nWhen is a good time for a quick 90 minute call?" },
	{ id: 'ad-degree', kind: 'ad', from: 'University of Degrees', address: 'dean@university-of-degrees.info', subject: 'Your PhD is ready for collection', body: 'Congratulations Doctor!\n\nBased on your LIFE EXPERIENCE you qualify for a PhD in a subject of your choice. No classes, no exams, no university.\n\nBuy two and get Dentistry free.' },
	{ id: 'ad-casino', kind: 'ad', from: 'LUCKY LARRY', address: 'larry@luckylarry-slots.biz', subject: '500 FREE SPINS (of what? find out)', body: "It's your old friend LARRY.\n\nI have 500 free spins and nobody to spin them. My wife says I should stop emailing strangers. She doesn't believe in me the way you do.\n\nLarry" },
	{ id: 'ad-duct', kind: 'ad', from: 'Duct Cleaning Dept', address: 'ducts@clean-ducts-now.biz', subject: 'FINAL NOTICE about your ducts', body: 'This is our FINAL notice about your ducts. (Notice 31 of 31. A new series starts Monday.)\n\nWhen did you last look inside your ducts? We have. We think about them often.' },
	{ id: 'ad-crystals', kind: 'ad', from: 'Moonwater Wellness', address: 'aura@moonwater-wellness.info', subject: 'Your aura is beige 🌙', body: "Our reader sensed your aura from here, and we're sorry, but it's beige.\n\nThe Citrine Healing Bundle will bring it up to at least a mustard. Comes with a pouch.\n\nNamaste & free shipping" },
	{ id: 'ad-pigeon', kind: 'ad', from: 'Gary', address: 'gary@garys-pigeons.biz', subject: 'pigeons', body: 'do you want pigeons\n\ni have pigeons\n\ngary' },
	{ id: 'ad-reunion', kind: 'ad', from: 'ClassFinder', address: 'memories@classfinder-alerts.biz', subject: 'Someone from school searched for you', body: 'Was it an old friend? An old flame? The boy who ate chalk?\n\nUpgrade to ClassFinder Gold to find out. (It was the boy who ate chalk. He is doing really well.)' },

	// ---- Phishing. Each breaks at least two of the rules above.
	{ id: 'phish-bank', kind: 'phish', from: 'Harbour Bank Security', address: 'security@harbourbank-verify.co', subject: 'Your account has been limited', body: 'Dear valued customer,\n\nWe have noticed an unusual sign-in to your account. For your safety it has been limited.\n\nConfirm your card details within 24 hours to avoid permanent closure.\n\nHarbour Bank Security Team', button: 'Confirm my details', con: 'a fake Harbour Bank email' },
	{ id: 'phish-parcel', kind: 'phish', from: 'CityPost Deliveries', address: 'tracking@citypost-parcels.net', subject: 'We could not deliver your parcel', body: 'Dear customer,\n\nYour parcel is waiting at our depot because of an incomplete address. A small redelivery fee applies.\n\nParcels not claimed within 48 hours are returned to sender.\n\nCityPost', button: 'Pay for redelivery', fee: 2.99, con: 'a fake parcel notice' },
	{ id: 'phish-landlord', kind: 'phish', from: 'Keystone Lettings', address: 'lettings@keystone-city.com', subject: 'IMPORTANT: change to rent payments', body: "Dear tenant,\n\nWe have changed banks. A one-off transfer is needed today to register you with our new account.\n\nThis will be taken off next month's rent.\n\nKeystone Lettings", button: 'Register my account', fee: 60, con: 'a fake letter from your landlord', when: (game) => game.homeId !== null },
	{ id: 'phish-tax', kind: 'phish', from: '{city} Tax Office', address: 'refunds@citytax-refund.org', subject: 'You are due a refund of $812.40', body: 'Dear taxpayer,\n\nAfter the last annual calculation we have determined that you are eligible for a refund of $812.40.\n\nEnter your card number to receive it. Refunds not claimed today will be kept.\n\nTax Office', button: 'Receive my refund', con: 'a fake tax refund' },
	{ id: 'phish-prince', kind: 'phish', from: 'Prince Emmanuel', address: 'prince.emmanuel@royal-treasury.info', subject: 'CONFIDENTIAL BUSINESS PROPOSAL', body: 'Dearest friend,\n\nI am a prince with $14,500,000 that I can not take out of my country without your help. You will keep 30%.\n\nTo begin, only a small transfer fee is needed. Tell no one, my uncles are watching.\n\nPrince Emmanuel', button: 'Send the transfer fee', fee: 120, con: 'a prince who was not a prince' },
	{ id: 'phish-lens', kind: 'phish', from: 'Lens Support', address: 'support@lens-copyright.net', subject: 'Your Lens will be deleted in 24 hours', body: 'Dear user,\n\nOne of your posts was reported for copyright. Your Lens and all your followers will be deleted.\n\nIf you think this is a mistake, sign in and appeal below.\n\nLens Copyright Team', button: 'Sign in and appeal', con: 'a fake Lens warning' },
	{ id: 'phish-nosh', kind: 'phish', from: 'Nosh Rewards', address: 'gifts@nosh-rewards.shop', subject: '🍜 You have won a year of free food', body: "Dear Nosh lover,\n\nYou are our 1,000,000th customer! A year of free food is waiting.\n\nWe just need a card to check that you're human. Nothing will be charged. Probably.\n\nNosh Rewards", button: 'Claim free food', con: 'a fake Nosh giveaway' },
	{ id: 'phish-invoice', kind: 'phish', from: 'Accounts Department', address: 'accounts@invoice-0093.biz', subject: 'Overdue invoice #0093', body: 'To whom it may concern,\n\nInvoice #0093 for $45.00 (Services) is now 30 days late. Pay today or it goes to our legal partners.\n\nQuestions about what the services were will delay the process.\n\nAccounts', button: 'Pay the invoice', fee: 45, con: 'an invoice for nothing' },
	{ id: 'phish-lottery', kind: 'phish', from: 'City Lottery Winners', address: 'winners@city-lottery.claims', subject: 'YOU HAVE WON $250,000', body: 'Dear lucky winner,\n\nYour email address was drawn in our international email lottery. No ticket was needed!\n\nPay the release fee and your $250,000 will arrive within the hour.\n\nWinners Department', button: 'Release my winnings', fee: 85, con: 'a lottery you never entered' },
	{ id: 'phish-recruiter', kind: 'phish', from: 'Global Talent HR', address: 'hr@global-talent-jobs.co', subject: 'Job offer: $900/day, no experience', body: 'Dear candidate,\n\nWe were very impressed with your CV, which we have not seen. You are hired as Remote Manager at $900 a day.\n\nTo post your laptop we need a refundable deposit.\n\nGlobal Talent HR', button: 'Pay the deposit', fee: 95, con: 'a job that never existed' },
	{ id: 'phish-video', kind: 'phish', from: 'Anonymous', address: 'watcher@dark-inbox.biz', subject: 'I have access to your device', body: 'Hello,\n\nI have recorded you through your camera. I have everything. You know what you did.\n\nPay me and I delete it. If not I send it to all your contacts.\n\nI am a professional, do not test me', button: 'Pay the hacker', fee: 150, con: 'a bluff: nobody had recorded anything' }
];

export function getMail(id: string): MailDef | null {
	return MAILS.find((m) => m.id === id) ?? null;
}

// ── Offers ───────────────────────────────────────────────────────────────────

/** What a job pays you: by your level in its skill, to the nearest five (surveys as they are). */
export function jobPay(job: MailJob, skills: string): number {
	const pay = job.basePay + (job.payPerLevel ?? 0) * (job.skill ? skillLevels(skills)[job.skill] : 0);
	return pay < 20 ? pay : Math.round(pay / 5) * 5;
}

/** What a brand pays for one post to this many followers. */
export function brandPay(followers: number): number {
	return Math.round((20 + 6 * Math.pow(followers, 0.5)) / 5) * 5;
}

/** Whether this life could be sent it now: its own `when`, a job's skill, a computer for work on one. */
export function mailFits(def: MailDef, game: Game): boolean {
	if (def.when && !def.when(game)) return false;
	if (def.kind !== 'job' || !def.job) return true;
	const { skill, minLevel, locationId } = def.job;
	if (skill && level(game, skill) < (minLevel ?? 0)) return false;
	return locationId !== null || !!getComputer(game.computerId);
}

/**
 * When a job at a place starts: the first day from tomorrow, within a week,
 * that it's open for the whole of it and doesn't clash with your shift or
 * another job you've agreed to (`taken`, days). Null if no day works.
 */
export function jobStart(job: MailJob, game: Game, from: number, taken: readonly number[]): number | null {
	if (job.locationId === null || job.hour === undefined) return null;
	const place = getLocation(job.locationId);
	if (!openThrough(place, job.hour, 0, job.minutes)) return null;
	const mine = jobFor(game);
	const end = job.hour + job.minutes / MINUTES_PER_HOUR;
	const today = Math.floor(from / MINUTES_PER_DAY) + 1;
	for (let day = today + 1; day <= today + DAYS_PER_WEEK; day++) {
		if (taken.includes(day)) continue;
		if (mine && isWorkday(mine, day) && job.hour < mine.shift.end && end > mine.shift.start) continue;
		return absMinutes(day, job.hour);
	}
	return null;
}

/** "Thursday at 13:00" for minutes since day 1. */
export function whenLabel(at: number): string {
	const minute = at % MINUTES_PER_DAY;
	return `${weekdayLabel(Math.floor(at / MINUTES_PER_DAY) + 1)} at ${timeLabel(Math.floor(minute / MINUTES_PER_HOUR), minute % MINUTES_PER_HOUR)}`;
}

/** Fill in the {placeholders} it has words for. */
export function fillMail(text: string, words: Record<string, string>): string {
	return text.replace(/\{(\w+)\}/g, (whole, key) => words[key] ?? whole);
}

// ── What the page gets ───────────────────────────────────────────────────────

/** A button under a mail. */
export interface MailAction {
	id: 'accept' | 'decline' | 'work';
	label: string;
	/** Under the time-passing screen: its line, and how long. */
	passes?: { label: string; minutes: number };
	/** Why it can't be pressed now. */
	problem?: string;
}

export interface MailView {
	id: number;
	from: string;
	address: string;
	subject: string;
	body: string;
	folder: MailFolder;
	read: boolean;
	state: MailState;
	/** absMinutes. */
	sentAt: number;
	/** One line on where an offer stands, or null. */
	status: string | null;
	actions: MailAction[];
}

/** A job you've said yes to, for the calendar and Do here. */
export interface MailJobView {
	id: number;
	title: string;
	from: string;
	/** Where; null on your computer. */
	locationId: string | null;
	/** When it starts (null: any time) and the last moment to start it; absMinutes. */
	startAt: number | null;
	endAt: number;
	minutes: number;
	pay: number;
	label: string;
}
