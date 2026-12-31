import { headlineText, newsEffect, seeded } from '$lib/game/news';
import { upcomingEvents } from '$lib/game/events';
import { getLocation } from '$lib/game/city';
import { hourLabel, weekdayLabel } from '$lib/game/clock';
import { seasonOf } from '$lib/game/seasons';
import { STOCKS, percentLabel, priceLabel, quotes } from '$lib/game/stocks';
import { getHome } from '$lib/game/homes';
import { jobFor } from '$lib/game/jobs';
import { getOutfit } from '$lib/game/wardrobe';
import { formatMoney } from '$lib/game/money';
import type { Site, SiteContext } from './types';

const WEATHER = {
	heatwave: 'Far too hot. Stay in the shade.',
	rain: 'Rain all day. Then more rain.',
	strike: 'Fine, but no buses to enjoy it from.'
} as const;

/** One of `items`, the same one all day. */
const today = <T,>(ctx: SiteContext, what: string, items: readonly T[]): T =>
	items[Math.floor(seeded('web', what, ctx.game.id, ctx.game.day)() * items.length)];

/** The sites that know what's going on: search, the list, the paper, the cameras, the boards. */
export const CITY_SITES: readonly Site[] = [
	{
		address: 'fetch.city',
		category: 'useful',
		blurb: 'You came from there. It is a dog. It brings things back.',
		pages: {
			'': `TITLE: Fetch
TAGLINE: You throw it. We bring it back.
LOOK: plain
EMOJI: 🐕
WIDGET: search
LINK: /about | About Fetch | and Biscuit
// If you're reading this you know what you're doing. See fetch.city/robots.`,
			'/about': `TITLE: About Fetch
LOOK: plain
EMOJI: 🐕
# About Fetch
Fetch is a search engine made by two people and a dog called Biscuit. We have looked at every site in {city}, some of them twice.
If you search for something and it isn't there, we go and look for it. Sometimes we come back with something else. That is how fetching works.
## How do you make money?
We don't. Biscuit had a sponsorship with a dog food firm but he didn't like the food and it showed.
## Is there anything you don't show?
A few sites asked us to leave them out. The list is public, because we were told lists like that have to be: [[/robots|robots]].
SNAIL`,
			'/robots': `TITLE: robots
LOOK: plain
EMOJI: 🤖
CODE: # Pages that asked Biscuit not to fetch them.
CODE: # Biscuit respects this. You are not Biscuit.
CODE:
CODE: Disallow: lostproperty.city/shelf-b
CODE: Disallow: thelastpage.city
CODE: Disallow: soup.city/again/again/again
CODE: Disallow: norbert.city
CODE: Disallow: laststop.city        # (we didn't add this one. it was here already)`
		}
	},
	{
		address: 'repository.city',
		category: 'useful',
		blurb: 'You are on it.',
		pages: {
			'': `TITLE: The Repository
TAGLINE: Every site in {city} worth a click, kept by hand by Norbert
LOOK: geo
EMOJI: 🗄️
SHOUT: *** NO ADS *** NO TRACKING *** NO COMPUTERS HELPED ME WITH THIS *** IF A LINK IS BROKEN SO AM I ***
Welcome. I have visited every one of these myself. If it's on the list, a human being thought it was worth your time. That human being is me.
WIDGET: directory
---
LINK: /snails | The snail hunt | I have hidden a snail on some of these pages. There is a prize.
LINK: /rejected | Rejected | Sites I will not list, and why.
LINK: /about | About Norbert | There's not much to tell.
COUNTER: 004817
// You looked at the source! Not many do. The ones who do usually find what isn't on the list.`,
			'/about': `TITLE: About Norbert
LOOK: geo
EMOJI: 🧔
# About me
I'm Norbert. I ran the public library's computer room for 31 years, until they turned it into a café. It is not a good café.
People used to ask me "where do I go on here?" and I'd write addresses on a slip of paper. When I left I had four drawers of slips. This site is the drawers.
## Things people ask
**Do you have a wife?** I have a snail. Her name is Doreen. [[/snails|She's in the hunt]].
**Can you add my site?** Send it to me. I'll look at it on Sunday.
**Are you all right?** Yes, thank you. It's kind of you to ask.`,
			'/rejected': `TITLE: Rejected
LOOK: geo
EMOJI: 🚫
# Sites I will not list
People keep asking about these. Here is why not.
ROW: Site | Reason
ROW: chair.city | It's a chair. That's all it is. I checked back after a year. Same chair.
ROW: A page about soup | It starts well. Then it keeps going. I had to have a lie down.
ROW: donotpress.city | I pressed it.
ROW: The last page | It says it's the last page. It isn't. There are pages after it. I hate a liar.
ROW: The one with the bus | No.
If you've found something that isn't here and isn't on the list either, good for you. Nobody pays me to find everything.
// All right. chair.city, soup.city, thelastpage.city. You didn't hear it from me.
// Not the bus. I mean it.`,
			'/snails': (ctx) => {
				const found = [...ctx.flags.keys()].filter((k) => k.startsWith('snail:')).length;
				const done = ctx.flags.has('snails-done');
				return `TITLE: The snail hunt
LOOK: geo
EMOJI: 🐌
# The snail hunt
BIG: 🐌
Doreen gets about. I've put her picture on {snails} pages around the web. Some are easy. Some are on sites I don't list. She's always at the bottom of the page, being quiet.
When you see her, click her. When you've found them all I send you the prize. It's real money. I don't spend much.
SIGN: ${done ? '**{name}** found every single one. I had to sit down.' : `You've found **${found}** of **{snails}**.`}
${done ? "## Hall of fame\n- {name}\n- A girl called Priya, who was eight\n- Me (doesn't count)" : "## Hall of fame\n- A girl called Priya, who was eight\n- Me (doesn't count)"}`;
			}
		}
	},
	{
		address: 'norbert.city',
		category: null,
		blurb: '',
		pages: {
			'': `TITLE: norbert.city
LOOK: plain
EMOJI: 🐌
This is just for me. It's where I test things.
testing testing
**bold** works
*slanted* works
BIG: 🐌
Reminder: bins Tuesday.
Reminder: Doreen likes cucumber and not lettuce, whatever the book says.
Reminder: write back to the person who said the list got them through the winter. Say something normal.
Draft 1: "Glad to hear it."
Draft 2: "It got me through it too."
Send draft 2.
SNAIL`
		}
	},
	{
		address: 'gazette.city',
		title: 'The {city} Gazette',
		category: 'useful',
		blurb: 'The paper. Mostly right. The corrections page is better than the paper.',
		pages: {
			'': (ctx) => {
				const { game } = ctx;
				const moves = quotes(game.id, game.day, game.hour)
					.map((q) => ({ ...q, change: q.open > 0 ? q.price / q.open - 1 : 0 }))
					.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
					.slice(0, 4);
				const on = upcomingEvents(game.day, game.hour, 3).slice(0, 5);
				const effect = newsEffect(game.id, game.day);
				const past = [1, 2, 3, 4].filter((d) => game.day - d >= 1).map((d) => `- ${weekdayLabel(game.day - d)}: ${headlineText(game.id, game.day - d, game.cityName)}`);
				return `TITLE: The {city} Gazette
TAGLINE: ${weekdayLabel(game.day)}, day ${game.day} · ${seasonOf(game.day).season.label} · Free, and worth it
LOOK: paper
EMOJI: 📰
# ${headlineText(game.id, game.day, game.cityName)}
${today(ctx, 'lede', [
	'The Gazette spoke to four residents about it. Three had an opinion. The fourth was a statue, and our reporter has been given the afternoon off.',
	'Reaction was mixed. "I hadn\'t heard," said a man outside the bakery, who then asked if we could stop filming. We were not filming.',
	'City Hall declined to comment, then rang back to ask what we were going to write, then declined again.',
	'Readers are asked not to ring the news desk about this. There is one phone, and Margaret is on it.'
])}
## Weather
${effect ? WEATHER[effect] : today(ctx, 'weather', ['Dry with some sun. Take a coat, though, because you never know.', 'Cloudy, then less cloudy. Nothing to write about, yet here we are.', 'Mild. A light wind from the direction of the kebab shop.'])}
## Markets
ROW: Share | Price | Today
${moves.map((q) => `ROW: ${STOCKS.find((s) => s.ticker === q.ticker)!.name} | ${priceLabel(q.price)} | ${percentLabel(q.change)}`).join('\n')}
## What's on
${on.length > 0 ? on.map((e) => `- **${e.event.name}** at ${getLocation(e.event.locationId).name}, ${e.live ? 'on now' : `${e.day === game.day ? 'today' : weekdayLabel(e.day)} from ${hourLabel(e.event.start)}`}`).join('\n') : 'Nothing. Go to bed.'}
## Earlier this week
${past.length > 0 ? past.join('\n') : 'The Gazette is new here too.'}
---
LINK: /letters | Letters | The bin people have written in again
LINK: /corrections | Corrections | We regret these
LINK: /classifieds | Classifieds | Two lines for a dollar`;
			},
			'/letters': `TITLE: Letters to the Gazette
LOOK: paper
EMOJI: ✉️
# Letters
POST: R. Pemberton, Mill Lane | The new bins are too tall. My wife can't reach the lid and I refuse to help on principle.
POST: The Bin Department | We have written to Mr Pemberton eleven times. The bins are the same bins.
POST: R. Pemberton, Mill Lane | Then my wife has got shorter, and I'd like to know what the council is doing about that.
POST: Dr A. Okonkwo, City Hospital | People do get shorter as they age. This is normal. I'd ask the paper to stop forwarding me these.
POST: Mrs Pemberton, Mill Lane | I can reach the lid. I just wanted him to do it once.
POST: Name withheld | To whoever sits at the back of the number 9 at 7.42 and hums: it's the wrong tune but please don't stop.`,
			'/corrections': `TITLE: Corrections
LOOK: paper
EMOJI: 🖍️
# Corrections and clarifications
- On Monday we said the mayor was "out of the question". This should have read "out of the country".
- A recipe on page 12 called for 40 cloves of garlic. It should have said 4. We've heard from many of you. We've smelled from more.
- We described Mr Alan Tibbs as "the late Alan Tibbs". He was late for the interview. He is alive, and has asked us to stop sending flowers.
- The crossword on Tuesday had no answers. This was not a puzzle. We forgot.
- We said the duck pond is two metres deep. It is forty centimetres deep. We're sorry to the man who dived.
- We printed a photo of a seagull with the caption "Deputy Mayor Fiona Marsh". The seagull was on page 6.
- An earlier correction said we regret the error. We've since looked at it again and we don't.`,
			'/classifieds': `TITLE: Classifieds
LOOK: paper
EMOJI: 🏷️
# Classifieds
ITEM: One roller skate | $4 | Left foot. No, I don't know either.
ITEM: Wedding dress | $60 | Never worn. Nothing sad, I just prefer the trouser suit.
ITEM: Drum kit | $20 | Sold by neighbour of owner. Buyer must collect while he's at work.
ITEM: Ladder, 6 m | $35 | Too tall for the house. Buyer must also take the hole in the ceiling.
ITEM: Exercise bike | $15 | 11 km on the clock.
ITEM: Haunted mirror | $9 | It isn't haunted. I'm just tired.
ITEM: WANTED: right roller skate | $4 | You know who you are.
LINK: cursedlistings.city | Looking for a flat? | Our property partner. We don't read what they send us`
		}
	},
	{
		address: 'cams.city',
		category: 'city',
		blurb: 'Cameras all over town. The pond one is lovely in the evening.',
		pages: {
			'': `TITLE: CityCams
TAGLINE: {city}, live, all day and all night
LOOK: amber
EMOJI: 📹
WIDGET: cams
These cameras were put up for the traffic. There isn't much traffic. Enjoy the view.
Camera 13 is the old bus stop on Depot Road. It has been out for years. We leave it on the list because taking it off costs more than leaving it on.
// ticket 2291: cam 13 is "dead" but the storage bill says it records between 2 and 4 every night. closing ticket. not my department`
		}
	},
	{
		address: 'thestoop.city',
		category: 'people',
		blurb: 'Neighbours being neighbours. Bring a coat, it gets chilly in there.',
		pages: {
			'': `TITLE: The Stoop
TAGLINE: Neighbours talking. Be nice. We know where you live, because you told us
LOOK: forum
EMOJI: 🏘️
SIGN: **Rule 1:** no names of real flats. **Rule 2:** no photos of other people's laundry. **Rule 3** was about Keith, and Keith has moved.
BOARD: stoop`
		}
	},
	{
		address: 'forkful.city',
		category: 'people',
		blurb: 'People reviewing places to eat, and also gyms, for some reason.',
		pages: {
			'': `TITLE: Forkful
TAGLINE: Honest reviews by hungry people
LOOK: sale
EMOJI: 🍴
Been somewhere? Say so. Five stars means it was great. One star means the reviewer was having a day.
BOARD: forkful`
		}
	},
	{
		address: 'missed.city',
		category: 'people',
		blurb: 'You saw somebody. You said nothing. You went home and typed it here. I cry every time.',
		pages: {
			'': `TITLE: Missed Connections
TAGLINE: You were there. I was there. I said nothing.
LOOK: cute
EMOJI: 💌
Everybody here is anonymous. If one of these is about you, say so, and we'll pass it on. If you're wrong it's embarrassing for about a minute.
BOARD: missed`
		}
	},
	{
		address: 'confess.city',
		category: 'people',
		blurb: 'No names. Some of these are about soup. Some are not about soup.',
		pages: {
			'': `TITLE: The Booth
TAGLINE: Say it. Nobody knows it's you
LOOK: occult
EMOJI: 🕯️
No names, no accounts, no record of who wrote what. People from all over {city} leave things here. You may have passed one of them today.
BOARD: confess`
		}
	},
	{
		address: 'homepages.city',
		category: 'people',
		blurb: 'Everybody gets one free page. Look what they do with it.',
		pages: {
			'': `TITLE: Homepages
TAGLINE: One free page for everyone in {city} since the modem days
LOOK: geo
EMOJI: 🏠
SHOUT: ~*~ your own little corner of the web ~*~ 2 MB of space ~*~ free background music has been switched off after complaints ~*~
WIDGET: homepages
## Old pages, still up
LINK: homepages.city/ines | Ines's page | Buses. Hasn't been touched in a long time.
LINK: homepages.city/tim | TIMS COOL SITE | Sharks. Tim is nine.
LINK: homepages.city/keith-and-linda | Keith & Linda | They share a page. It's going fine.`,
			'/tim': `TITLE: TIMS COOL SITE
TAGLINE: by tim (9)
LOOK: geo
EMOJI: 🦈
SHOUT: WELCOME TO MY SITE !!!!!!!!!!!!!!! IF YOUR MY SISTER GO AWAY !!!!!!!!!!!!!!!
BIG: 🦈🦈🦈🦈🦈
# SHARK FACTS
- a shark can smell blood from 1 mile (true)
- a shark does not have bones (true)
- a shark can not go in the duck pond (i asked)
- a shark is older than TREES (true my teacher did not believe me and then she looked)
- if a shark stops it dies thats why i cant sit still in class
# TOP 5 ANIMALS
ROW: 1 | shark
ROW: 2 | hammer head shark
ROW: 3 | dog
ROW: 4 | other sharks
ROW: 5 | my sister (she made me put this)
# NEWS
i am going to be a shark doctor. NOT a doctor who is a shark. people keep asking
gran if you are reading this THANK YOU for the book. gran has a site to its about soup and stew grandmasgarden.city
COUNTER: 000012
LEARN: logic 2`,
			'/keith-and-linda': `TITLE: Keith & Linda's Page
TAGLINE: Welcome to our home on the web!!
LOOK: cute
EMOJI: 💔
SIGN: As agreed with the mediator, each of us has **half**. Please do not type in the other person's half. **Keith.**
SPLIT:
# LINDA
Hello! I'm doing really well, thanks for asking.
I've taken up pottery. It turns out I'm good at it. I was never told I was good at things.
PIC: park | Me and the girls went for a walk. No one was looking at the football scores.
ITEM: Vase | $25 | Made by me
ITEM: Bowl | $15 | Made by me
ITEM: Mug that says "Keith" | $1 | Smashed. Sold as art
Barry from pottery says hello.
OTHER:
# KEITH
Hello. I'm also doing well. Better, probably.
I've got the caravan. It's parked. It doesn't start but I'm in it.
PIC: ramen | Dinner for one. The best kind, as you get all of it.
Who is Barry
ITEM: Pottery wheel | $5 | Found in garage. Going cheap, today only
I've been told to take that down
Is Barry reading this
END
---
## Things we still agree on
- The dog lives with whoever has chicken
- The song at the wedding was good
- This page stays up
COUNTER: 000388
// L: Keith, I can see your notes in the source as well.
// K: I know. The mug was a good mug, Lin.
// L: I kept the handle.`
		}
	},
	{
		address: 'theduckknows.city',
		category: 'useful',
		blurb: 'A duck that tells you about tomorrow. I laughed. Then it rained.',
		pages: {
			'': `TITLE: The Duck Knows
TAGLINE: Tomorrow, today, from a duck
LOOK: garden
EMOJI: 🦆
There is a duck on the pond in City Park. She knows what's going to happen tomorrow. We don't know how. We write down what she says.
WIDGET: duck
## Questions
**How often is she right?** So far, always.
**Does she do lottery numbers?** She was asked. She bit the man.
**Can I meet her?** She's the one at the edge who's looking at you.
SNAIL`
		}
	},
	{
		address: 'whoisthat.city',
		title: 'WhoIsThat',
		category: 'questions',
		blurb: 'Type nothing. Click nothing. It already knows. I put a sock over my webcam.',
		pages: {
			'': (ctx) => {
				const { game } = ctx;
				const home = getHome(game.homeId);
				const job = jobFor(game);
				const late = game.hour < 5;
				return `TITLE: WhoIsThat
TAGLINE: We know. We just like it when you look.
LOOK: corp
EMOJI: 👁️
# Hello, {name}.
You're our favourite kind of visitor: the kind who looks themselves up. Here is what we sell about you.
ROW: What | Our file | Price
ROW: Home | ${home ? `${home.name}, ${formatMoney(home.weeklyRent)} a week` : 'Not at the moment'} | $0.12
ROW: Work | ${job ? job.title : 'Between things. For how long, we could not say. (We could.)'} | $0.09
ROW: Cash | ${formatMoney(game.money)} | $0.30
ROW: Usually wears | ${getOutfit(game.outfitId).name} | $0.02
ROW: Awake at | ${late ? 'This hour, apparently' : 'Normal times, today'} | $0.04
ROW: Hungry | ${game.hunger >= 60 ? 'Yes. You should eat something' : 'Not very'} | $0.01
ROW: Followers | ${game.followers.toLocaleString('en-US')} | $0.01
ROW: Clicks "opt out" | We'll know in a moment | $0.50
SIGN: The whole file costs **$1.09**. A sandwich firm has bought it twice.
LINK: /opt-out | Opt out | Remove my data, please`;
			},
			'/opt-out': `TITLE: Opt out
LOOK: corp
EMOJI: 👁️
# We're sorry to see you go
To remove your data, please confirm you're you.
ROW: Your name | {name}
ROW: Is that right? | Yes
ROW: Thank you | You're welcome
All done. We've removed the old file and made a new one called "{name} (doesn't want to be on file)". It sells for more.
LINK: /opt-out/really | Opt out of that too | It's worth a try`,
			'/opt-out/really': `TITLE: Fine
LOOK: plain
EMOJI: 👁️
Fine.
You're the first person this week to click that one. Dev here. I've actually deleted it. Don't tell sales.
Have a snail. I think it's Norbert's.
SNAIL`
		}
	}
];
