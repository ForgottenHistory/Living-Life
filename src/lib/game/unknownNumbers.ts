/**
 * Texts from numbers you don't have: someone who got the wrong number, or a
 * scammer working on you. Tunables and pure helpers, shared by client and
 * server; the service is `unknownNumberService`.
 *
 * The two open the same way on purpose: a wrong number and the crypto
 * "mentor" both start with a text meant for someone else, and both show as a
 * bare number until a wrong number becomes someone you know.
 */

/** Percent chance, after an action that turns up nobody, that a stranger texts (the user's default; General settings → Phone). */
export const DEFAULT_STRANGER_TEXT_CHANCE = 5;

/** A stranger's text is a real person's wrong number this share of the time (when someone in the library is left to send one). */
export const WRONG_NUMBER_SHARE = 0.45;

/**
 * Your replies to a wrong number before you've got talking enough that they
 * go in your phone as a contact, with their name and face, and the thread
 * moves to Messages like anyone else's.
 */
export const WRONG_NUMBER_SAVE_AFTER = 3;

/**
 * `contacts.locationId` of someone you got talking to after they texted the
 * wrong number. Not a city location: read it through `metLabel` /
 * `metPlaceLabel` (apps.ts).
 */
export const WRONG_NUMBER_LOCATION_ID = 'text:wrong-number';

export function isWrongNumberContact(locationId: string): boolean {
	return locationId === WRONG_NUMBER_LOCATION_ID;
}

/** A scammer you've left on read nudges again after this many game hours, up to MAX_FOLLOW_UPS times, then gives up. */
export const FOLLOW_UP_HOURS = 5;
export const MAX_FOLLOW_UPS = 2;

/** From this logic level something tells you whether an unknown number is genuine (a line under the number). */
export const SCAM_SENSE_LEVEL = 3;

/**
 * How much a card skim takes the day after you paid a "fee" through a link:
 * this share of your cash, at least SKIM_MIN (or all of it).
 */
export const SKIM_SHARE = 0.2;
export const SKIM_MIN = 40;

export interface ScamAsk {
	amount: number;
	/** What the money is for, as the scammer puts it (in the prompt and the request). */
	pretext: string;
	/** Their text making the ask when the LLM can't write it. */
	line: string;
}

export interface Scam {
	id: string;
	/** For the feed once it's found out: "a 'new phone' scam". */
	label: string;
	/** Who they make themselves out to be, for the prompt. */
	persona: string;
	/** How the con goes, for the prompt. */
	script: string;
	/** Their first text(s), one per line ({city} is filled in). */
	opener: string;
	/** Your replies before the first ask; 0 = the opener asks. */
	askAfter: number;
	/** Each ask after the last is paid; once they're all paid, they vanish. */
	asks: ScamAsk[];
	/** Paying goes through a link that skims your card a day later. */
	skims?: boolean;
	/** Replies when the LLM can't write one, before the ask. */
	chatter: string[];
	/** A nudge when you've left them on read. */
	nudges: string[];
	/** Their last text once the final payment is in. */
	farewell: string;
	/** Only sent to a life where it'd land (a record makes the police one bite). */
	when?: (game: ScamTarget) => boolean;
}

export interface ScamTarget {
	criminalRecord: number;
	heat: number;
}

export const SCAMS: Scam[] = [
	{
		id: 'new-phone',
		label: "a 'new phone, it's me' scam",
		persona:
			"Someone who never says who they are, only 'it's me', as if they're a close friend or family member of the player who lost their phone. Warm, panicky, uses 'x' and pet names, dodges any question that would prove who they are.",
		script:
			"Pretend to be someone close who lost their phone and has a new number. Get the player to go along with 'it's me' without naming anyone. Then a money emergency: rent due today and the banking app is locked on the old phone. Beg, promise to pay back tomorrow.",
		opener: "hey it's me!! dropped my phone in the river like an idiot, this is my new number x\nsave this one",
		askAfter: 1,
		asks: [
			{
				amount: 380,
				pretext: "rent's due today and their banking app is locked on the old phone",
				line: "ok this is so embarrassing but rent is due TODAY and my bank app is locked on the old phone 😭 could you send $380? I'll pay you back tomorrow I swear"
			},
			{
				amount: 450,
				pretext: 'the landlord added a late fee and they need the rest before they get kicked out',
				line: "you're a lifesaver!! ugh but the landlord's added a late fee, I'm $450 short now. I hate asking. please x"
			}
		],
		chatter: ["it's me silly 😂 who else", 'my old phone is literally at the bottom of the river lol', "can't really talk, in a queue. you around later?"],
		nudges: ['hello?? x', 'did you get my texts?'],
		farewell: "thank you so so much, honestly don't know what I'd do without you ❤️ talk tomorrow x"
	},
	{
		id: 'parcel',
		label: 'a fake delivery text',
		persona: "An automated-sounding 'CityPost' delivery notice. If the player replies, a stiff 'customer support agent' answers in corporate phrasing with small grammar slips.",
		script:
			'A parcel is supposedly held at the depot over an incomplete address. They want a tiny redelivery fee paid through a link. Push urgency: it goes back to the sender in 24 hours.',
		opener: 'CityPost: Your parcel is held at the {city} depot due to an incomplete address. Pay the $2.99 redelivery fee within 24h: citypost-redeliver.co/x8f2',
		askAfter: 0,
		asks: [
			{
				amount: 2.99,
				pretext: 'the redelivery fee for the held parcel, paid through their link',
				line: 'CityPost: Final notice. Your parcel will be returned to sender. Pay $2.99 now: citypost-redeliver.co/x8f2'
			}
		],
		skims: true,
		chatter: ['Dear customer, this is CityPost support. Your parcel is waiting at depot. Please complete the redelivery fee to schedule.', 'We are unable to share contents of parcel for security reason.'],
		nudges: ['CityPost: Reminder, your parcel is still held. Pay the $2.99 fee: citypost-redeliver.co/x8f2'],
		farewell: 'CityPost: Payment received. Your redelivery is being scheduled. Thank you.'
	},
	{
		id: 'crypto-mentor',
		label: 'a crypto "mentor" scam',
		persona:
			"Someone who pretends to have texted the wrong number (a friend about golf on Saturday), then lingers: friendly, polished, a bit flirty, glamorous life (travel, wine, a 'family office'). Picks a first name and keeps it.",
		script:
			"Act like the first text was a genuine wrong number. Turn it into a friendship over a few texts: ask about the player's life, share their own enviable one. Then casually mention how much they make on a crypto trading platform their uncle got them into, and offer to show the player how. The asks: a first deposit to start, then a 'withdrawal tax' on fake profits, then a 'verification deposit'.",
		opener: 'Hi Daniel, are we still on for golf Saturday? I booked the 10am tee',
		askAfter: 4,
		asks: [
			{
				amount: 500,
				pretext: 'a first deposit on the trading platform they use, which they swear doubles within a week',
				line: "Honestly start small, $500 is plenty. Send it to my account and I'll set you up on the platform tonight, you'll see the first returns by the weekend 🥂"
			},
			{
				amount: 1200,
				pretext: "the platform's 20% tax to withdraw the player's 'profits' (they claim the balance is now $1,740)",
				line: "Look at that, your balance is $1,740 already! To withdraw you just pay the 20% tax first, $1,200. It's the rules there, I paid it too"
			},
			{
				amount: 2500,
				pretext: "a 'verification deposit' because the account got flagged for large gains, refunded on withdrawal",
				line: "Ugh, they've flagged your account for unusual gains. You need a $2,500 verification deposit and then everything unlocks, it comes back with the withdrawal"
			}
		],
		chatter: [
			'Oh sorry, wrong number! 😅 Have a lovely evening though',
			"Haha well since we're talking, what do you do?",
			'I just got back from a wine trip, honestly I need a holiday from my holiday',
			"My uncle got me into trading a few years ago, now I mostly work from wherever I like"
		],
		nudges: ['Hey stranger, everything ok? 😊', "Busy day? I was just thinking about our chat"],
		farewell: "Done! Your withdrawal is processing, give it 24 hours. So glad wrong numbers happen 🥂"
	},
	{
		id: 'prize',
		label: 'a fake giveaway',
		persona: "A 'FreshWay Rewards' promotions account: exclamation marks, CAPS, emojis, a 'claims agent' if pushed.",
		script: "The player's number was 'drawn' in a $1,000 FreshWay gift card giveaway. To claim it they pay a small processing and delivery fee through a link.",
		opener: '🎉 CONGRATULATIONS! Your number was drawn in the FreshWay {city} Summer Giveaway: a $1,000 gift card! Reply YES to claim before midnight',
		askAfter: 1,
		asks: [
			{
				amount: 45,
				pretext: 'the processing and delivery fee for the $1,000 gift card, paid through their link',
				line: 'Great news! 🎁 To release your $1,000 gift card just cover the $45 processing + delivery fee here: freshway-claims.net/win'
			}
		],
		skims: true,
		chatter: ['This is a genuine FreshWay promotion! 100% legit ✅', 'Only 3 prizes left unclaimed in {city}! ⏰'],
		nudges: ['⏰ LAST CHANCE: your $1,000 FreshWay gift card expires at midnight! Reply YES'],
		farewell: '✅ Claim processed! Your gift card will arrive within 5-7 working days. Thank you for shopping FreshWay!'
	},
	{
		id: 'task-job',
		label: 'a fake job offer',
		persona: "'Linda from TalentBridge Recruitment', relentlessly upbeat, business-casual, lots of 'dear' and 'kindly'.",
		script:
			"Offer a remote part-time job rating hotels from the phone for $300-$800 a day. Talk up the easy money. The asks: a deposit 'to unlock the task queue', then a top-up because a 'combo task' put the account negative, needed to withdraw a $1,140 commission.",
		opener: "Hello! I'm Linda from TalentBridge Recruitment 😊 We came across your CV online. We have a flexible remote role, $300-$800 a day rating hotels from your phone. Interested?",
		askAfter: 2,
		asks: [
			{
				amount: 120,
				pretext: 'a refundable deposit to unlock the task queue on the work platform',
				line: 'Wonderful! To activate your work account kindly make a $120 refundable deposit to unlock your task queue. It comes back with your first payout 😊'
			},
			{
				amount: 600,
				pretext: "a top-up because a 'combo task' put the account negative; without it the $1,140 commission can't be withdrawn",
				line: "Congratulations, you hit a combo task! 🎉 Your account shows -$600 until it's topped up, then you can withdraw your $1,140 commission"
			}
		],
		chatter: ['Very simple dear, you just rate hotels and earn commission on each one!', 'Many of our members earn $500 their first day 😊'],
		nudges: ['Hello dear, are you still interested in the position? Places are filling fast!'],
		farewell: 'Thank you dear, your withdrawal is being processed by finance. Have a blessed day 😊'
	},
	{
		id: 'police-fine',
		label: 'a fake police fine',
		persona: "The 'Central Precinct Fines Office': clipped, official, threatening, reference numbers, 'failure to comply'.",
		script:
			'There is supposedly an outstanding penalty notice on the player. Pay today through a link or a warrant is issued. If questioned, quote a reference number and get sterner.',
		opener: 'Central Precinct Fines Office: An outstanding penalty notice (ref CP-48213) is registered to this number. Pay $250 today to avoid a warrant: precinct-fines.org/pay',
		askAfter: 0,
		asks: [
			{
				amount: 250,
				pretext: 'the outstanding penalty notice, to avoid a warrant',
				line: 'Central Precinct: FINAL WARNING. Ref CP-48213 remains unpaid. Pay $250 today: precinct-fines.org/pay'
			}
		],
		skims: true,
		chatter: ['This notice relates to ref CP-48213. Details are available once payment is made.', 'Failure to comply will result in a warrant being issued.'],
		nudges: ['Central Precinct: Ref CP-48213 is still outstanding. A warrant will be issued if unpaid.'],
		farewell: 'Central Precinct: Payment received for ref CP-48213. No further action will be taken.',
		// It only bites if you've had dealings with them
		when: (game) => game.criminalRecord > 0 || game.heat > 0
	}
];

export function getScam(id: string | null): Scam | null {
	return SCAMS.find((s) => s.id === id) ?? null;
}

/** A made-up phone number, the way the city writes them. */
export function fakeNumber(random: () => number = Math.random): string {
	const digits = (n: number) =>
		Array.from({ length: n }, () => Math.floor(random() * 10)).join('');
	return `+1 (555) ${digits(3)}-${digits(4)}`;
}

/** How a card skim comes out of `money`. */
export function skimAmount(money: number): number {
	if (money <= 0) return 0;
	return Math.round(Math.min(money, Math.max(SKIM_MIN, money * SKIM_SHARE)) * 100) / 100;
}

/** One unknown thread in the phone's list. */
export interface UnknownListItem {
	id: number;
	number: string;
	state: UnknownState;
	lastText: { content: string; mine: boolean; day: number | null; hour: number | null; minute: number | null } | null;
	unread: number;
}

/** open: talking; blocked: you blocked them; gone: took the money and vanished; quiet: gave up on you. */
export type UnknownState = 'open' | 'blocked' | 'gone' | 'quiet';
