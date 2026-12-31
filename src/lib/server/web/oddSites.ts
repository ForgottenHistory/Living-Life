import { MINUTES_PER_DAY } from '$lib/game/clock';
import type { Site, SiteContext } from './types';

/** Days it takes to get to the front of the queue at waitingroom.city, and how long the queue is. */
const QUEUE_DAYS = 5;
const QUEUE_LENGTH = 4812;

function queue(ctx: SiteContext): number {
	const since = ctx.flags.get('queue')?.at ?? ctx.now;
	return Math.max(0, Math.ceil(QUEUE_LENGTH * (1 - (ctx.now - since) / (QUEUE_DAYS * MINUTES_PER_DAY))));
}

/** The sites that are just somebody's idea of a good time. */
export const ODD_SITES: readonly Site[] = [
	{
		address: 'basement.city',
		category: 'waste',
		blurb: 'A radio in a basement. Four stations. It keeps playing while you look at other things.',
		pages: {
			'': `TITLE: Basement Radio
TAGLINE: Broadcasting from under a dry cleaner's since nobody asked
LOOK: zine
EMOJI: 📻
Four stations, one basement, no licence. Pick one and go and do something else. It'll follow you around.
WIDGET: radio
## Who's down here
- **Oz** does the slow one.
- **Mrs Halloway** does the lift music. She did it for real lifts for 40 years.
- **Nobody** does Pirate 4AM. We've checked.
- **The Numbers** came with the basement. We can't turn it off.`
		}
	},
	{
		address: 'donotpress.city',
		category: null,
		blurb: '',
		pages: {
			'': `TITLE: Do not press
LOOK: plain
EMOJI: 🔴
WIDGET: button`
		}
	},
	{
		address: 'adoptarock.city',
		category: 'waste',
		blurb: 'It is what it says. I have one. He is called Peter. He writes.',
		pages: {
			'': `TITLE: Adopt a Rock
TAGLINE: Every rock deserves a home
LOOK: garden
EMOJI: 🪨
There are more rocks in {city} than people. Most of them have never had a name. You can change that for one of them, for free.
WIDGET: rock
## What you get
- A rock. It stays here with us, where there's gravel.
- Letters. Our rocks write to their owners by email. They have a lot of time.
- Nothing else. It's a rock.
LINK: /stories | Happy stories | From real owners`,
			'/stories': `TITLE: Happy stories
LOOK: garden
EMOJI: 🪨
# Happy stories
POST: Marta | I was lonely after I moved here. Now I have Brian. Brian is 300 million years old and has never once interrupted me.
POST: Dev | My rock sent me a birthday card before my brother did.
POST: Norbert | Peter and Doreen get on. She sits on him.
POST: Suit, 41 | I've told my rock about work. He agrees with me.`
		}
	},
	{
		address: 'waitingroom.city',
		title: 'The Waiting Room',
		category: 'questions',
		blurb: 'You wait. I am number 212 as I write this. I have a good feeling.',
		pages: {
			'': (ctx) => {
				const place = queue(ctx);
				if (place === 0)
					return `TITLE: The Waiting Room
LOOK: cute
EMOJI: 🚪
# You may go in now, {name}
BIG: 🚪
The door's open. It was a long wait, and you didn't push.
LINK: /inside | Go in | Wipe your feet`;
				return `TITLE: The Waiting Room
TAGLINE: Thank you for your patience
LOOK: corp
EMOJI: 🎟️
# You are number ${place.toLocaleString('en-US')} in the queue
You don't have to stay on the page. Your place is kept. It takes some days.
Please don't ask what's behind the door. The people who know are in there, and they haven't come out to tell us.
POST: Number ${(place + 1).toLocaleString('en-US')} | Is this moving?
POST: Number ${Math.max(1, place - 1).toLocaleString('en-US')} | It's moving. I was further back when I got married.
SIGN: The plant is real. Please don't water it. Everyone waters it.`;
			},
			'/inside': (ctx) =>
				queue(ctx) === 0
					? `TITLE: Inside
LOOK: cute
EMOJI: 🍪
# Oh, hello!
It's a small room with good chairs. There's a man called Colin and a plate of biscuits. Colin gets up when he sees you.
"You waited," he says. "Hardly anyone does. They think there has to be something better than biscuits."
You sit down for a bit. It's quiet. The biscuits are very good. On the way out he puts something in your hand and says it's for the bus.
CLAIM: colin | Say thank you to Colin
SNAIL`
					: `TITLE: Please wait
LOOK: corp
EMOJI: ✋
# Not yet
We admire the initiative. Back of the line, please. We've kept your place.
LINK: waitingroom.city | Back to the queue |`
		}
	},
	{
		address: 'terms.city',
		category: 'questions',
		blurb: 'It is only terms and conditions. There is no product. I read all of it. Glad I did.',
		pages: {
			'': `TITLE: Terms and Conditions
TAGLINE: Please read before use. There is nothing to use
LOOK: plain
EMOJI: 📜
# Terms and Conditions
**1. Agreement.** By reading this sentence you have agreed to this sentence.
**2. The Service.** There is no Service. "The Service" means whatever you were hoping for.
**3. You.** "You" means you. "We" means Gareth. Gareth is one person but was told "we" sounds better.
**4. Conduct.** You may not use the Service to do crimes, to impersonate Gareth, or to win arguments with your sister.
**5. Payment.** You owe us nothing. Please don't make this weird.
**6. Cookies.** We don't use cookies. Gareth has eaten them, and that isn't a joke about computers.
**7. Liability.** If you hurt yourself on this page, for example by reading it while walking, that's on you.
**8. Privacy.** We don't collect anything. Gareth would like to know how you're doing, but in a normal way.
**9. Changes.** We may change these terms at any time, and we do, mostly at night.
**10. Birds.** This section was about birds. It has been settled out of court.
**11. Definitions.** "Reasonable" means what Gareth's mum would think. "Promptly" means by Thursday. "In perpetuity" means until Gareth forgets.
**12. Severability.** If one of these terms is found to be nonsense, the others are still in force, which is worrying, because they're also nonsense.
**13. Prize.** Nobody reads this far. In four years, nobody has. If you're here, Gareth would like to give you twenty dollars. This is a real clause. Press the button.
CLAIM: terms | I read clause 13
**14. Governing law.** These terms are governed by the laws of {city}, and by Gareth's mum.
**15. The end.** Thank you for reading. You're a careful person and somebody should have told you so by now.`
		}
	},
	{
		address: 'soup.city',
		category: null,
		blurb: '',
		pages: {
			'': `TITLE: The soup is ready
LOOK: garden
EMOJI: 🍲
# The soup is ready
It smells good. There's a bowl for you. There's a spoon in it already.
LINK: /again | Have some soup |`,
			'/again': `TITLE: The soup is ready
LOOK: garden
EMOJI: 🍲
# The soup is ready
That was nice. The bowl is full again. You don't remember anyone filling it.
You think it's leek.
LINK: /again/again | Have some more |
LINK: soup.city | Thank you, I'm full |`,
			'/again/again': `TITLE: The soup is ready
LOOK: occult
EMOJI: 🍲
# The soup is ready
It isn't leek.
There are other people at the table now. They're all eating. Nobody looks up, but someone moves over to make room.
LINK: /again/again/again | Sit down |
LINK: /again | I should go |`,
			'/again/again/again': `TITLE: the soup
LOOK: occult
EMOJI: 🥄
# the soup is ready for you
BIG: 🥄🥄🥄🥄🥄🥄🥄
Somebody at the far end puts down their spoon and says "it's {name}." Everyone nods. They seem relieved.
"We were worried you'd fill up on bread."
LINK: /again/again/again/bowl | Look in the bowl |`,
			'/again/again/again/bowl': `TITLE: oh
LOOK: cute
EMOJI: 🐌
At the bottom of the bowl there's a small snail, quite happy, wearing a crouton.
Everyone claps.
"Every time," says the person next to you, wiping their eyes. "Gets me every time."
LINK: grandmasgarden.city/stew | Ask for the recipe | It was leek after all
SNAIL`
		}
	},
	{
		address: 'grandmasgarden.city',
		category: 'useful',
		blurb: 'Dot\'s recipes. She is Tim\'s gran. She will tell you about Tim.',
		pages: {
			'': `TITLE: Grandma's Garden
TAGLINE: Recipes, vegetables, and my grandson Tim
LOOK: garden
EMOJI: 🥕
Hello dear. I'm Dot. My grandson [[homepages.city/tim|Tim]] made me this page so I'd stop ringing people up with recipes.
LINK: /stew | The leek stew | The one everyone asks about
LINK: /omelette | Omelette for one | For when it's been a day
LINK: /tomatoes | How to talk to tomatoes | It does work
Today's weather: put a hat on.
PIC: park:morning | My allotment is just past these trees`,
			'/stew': `TITLE: The leek stew
LOOK: garden
EMOJI: 🥬
# The leek stew
- 3 leeks. Wash them properly. There's more mud in a leek than you'd think
- 2 potatoes, cut small, because you're hungry now, not in an hour
- An onion. Cry if you need to, nobody can tell
- Butter. More than that
- Stock, hot
Cook the leeks and onion in the butter, slowly, with the lid on. **Slowly.** If it's brown, you rushed, and we both know why you're rushing.
Add the potato and stock. Leave it for as long as a good phone call. Squash some of it with a fork.
Eat it from the pot if you're on your own. I won't tell.
LEARN: cooking 6`,
			'/omelette': `TITLE: Omelette for one
LOOK: garden
EMOJI: 🍳
# Omelette for one
Three eggs, not two. You deserve three.
Hot pan, butter in, wait till it stops talking. Eggs in. Pull the edges to the middle with a spatula and tilt the pan so the wet bit runs out to the side.
Stop when it still looks a little wet. It'll finish on the plate. Most people overcook an egg because they don't trust it.
Then sit down to eat it. At a table. With a plate.
LEARN: cooking 4`,
			'/tomatoes': `TITLE: How to talk to tomatoes
LOOK: garden
EMOJI: 🍅
# How to talk to tomatoes
Start with the weather. Then tell them something you haven't told anybody.
I told mine about Harold in the summer he died. Best crop I ever had. I gave them away in bags, and the whole street had sauce till Christmas.
Water in the morning, not at night. Take off the little side shoots. That's really all it is, dear.
SNAIL`
		}
	},
	{
		address: 'pigeonwatch.city',
		category: 'city',
		blurb: 'Every pigeon in the city, by name. The man is not well, but the work is good.',
		pages: {
			'': `TITLE: PigeonWatch
TAGLINE: The full register of the pigeons of {city}
LOOK: wiki
EMOJI: 🐦
There are 1,904 pigeons in {city}. I know 611 of them. This is the public register.
ROW: Name | Where | Known for
ROW: [[/gerald|Gerald]] | Town hall clock | Everything
ROW: Little Susan | Corner Café | Has never paid
ROW: The Accountant | Outside The Office | Walks in straight lines. Judges you
ROW: Big Susan | City Park | Actually smaller than Little Susan. There was a mix-up
ROW: Unknown (grey) | Everywhere | 1,293 of these
LINK: /gerald | Gerald | His own page. He earned it
LINK: /how-to-tell | How to tell them apart | A short course`,
			'/gerald': `TITLE: Gerald
LOOK: wiki
EMOJI: 🐦
# Gerald
**Gerald** (hatched on the town hall roof) is a pigeon. He has been on the clock for nine years.
## Career
In his second year Gerald stood on the minute hand and made the whole city eleven minutes late. Four people missed a train that later broke down. They send him seed.
He has been "arrested" twice. Both times the paperwork listed his job as "none", which I've appealed.
## Personal life
Gerald and Little Susan were together for a spring. It ended over a chip.
## Feud with the parrot
See the Gazette. I'm not neutral on this, so I won't write about it here.
LEARN: logic 2`,
			'/how-to-tell': `TITLE: How to tell pigeons apart
LOOK: wiki
EMOJI: 🔎
# How to tell pigeons apart
- **Look at the walk.** Everyone looks at the feathers. Feathers change. A walk doesn't.
- **Look at who moves first** when you drop a crumb, and who waits. The one who waits is in charge.
- **Give it a name within ten seconds.** If you wait longer you'll overthink it and end up with "Grey 14". I have a Grey 14. I regret it.
- **Go back the next day.** That's the whole trick. Most people only ever see a pigeon once.
This also works on people.
LEARN: charisma 3`
		}
	},
	{
		address: 'benches.city',
		category: 'city',
		blurb: 'Reviews of benches. I agree with nearly all of them.',
		pages: {
			'': `TITLE: The Bench Review
TAGLINE: I sit on them so you know
LOOK: zine
EMOJI: 🪑
# {city}'s benches, reviewed
POST: Bench 4, City Park, facing the pond | ★★★★★ Smooth, warm by ten, and a duck comes to you. I proposed on this bench. She said yes, and later no, and I still give it five.
POST: Bench outside Keystone Realty | ★☆☆☆☆ Cold metal, with bars so nobody can lie down. A bench that doesn't want you.
POST: Tram stop, Mill Lane | ★★★☆☆ Good back support. Somebody has carved "KEITH" into it, and somebody else has carved "NO".
POST: The low wall behind the gym | ★★★★☆ Not a bench. Better than a lot of benches. Smells of rubber.
POST: Town hall steps | ★★☆☆☆ These are steps.
## How I score
One star for comfort, one for the view, one for shade, one for company, and one for whether I felt better when I stood up.`
		}
	},
	{
		address: 'cursedlistings.city',
		category: 'useful',
		blurb: 'Flats. If you think your rent is bad.',
		pages: {
			'': `TITLE: Cursed Listings
TAGLINE: Homes for people who have run out of options
LOOK: sale
EMOJI: 🏚️
SHOUT: NEW TODAY: CUPBOARD WITH VIEW OF ANOTHER CUPBOARD *** OPEN PLAN (NO WALLS) *** NO PETS NO KIDS NO TALL PEOPLE
ITEM: Cosy studio, city centre | $700/wk | The bed is in the shower. The shower is in the kitchen. The kitchen is in the hallway, which is shared.
ITEM: Loft with character | $450/wk | The character is called Len. He comes with the loft.
ITEM: Quiet basement | $320/wk | Very quiet. Too quiet. Then not quiet, at about four.
ITEM: Room in friendly house | $280/wk | Six housemates, all named Josh. Applicants should be named Josh.
ITEM: Garden flat | $510/wk | No flat. It's a garden.
ITEM: Penthouse* | $900/wk | *The word "Penthouse" is on the door. It was there when we moved in.
SIGN: Viewings are at midnight. Bring a deposit, a torch, and somebody you trust.
LINK: /len | A note from Len | He asked us to put it up`,
			'/len': `TITLE: A note from Len
LOOK: plain
EMOJI: 🧦
Hello, I'm Len.
I'm quiet, I'm clean, and I make a very good soup on Sundays. I was here before the kitchen.
The last tenant left me a note saying I was the best thing about the place. The one before that didn't leave a note, as he left through the window, but he waved.
I'm not a ghost. People ask. I'm just thin.`
		}
	},
	{
		address: 'spiresystems.city',
		category: 'firms',
		blurb: 'Tall building, small site. I still don\'t know what they do.',
		pages: {
			'': `TITLE: Spire Systems
TAGLINE: Tomorrow's solutions to yesterday's meetings
LOOK: corp
EMOJI: 🗼
# We build what's next. Then we build what's after that, to fix it.
Spire Systems helps forward-looking companies look forward, forwards.
ROW: 14,000 | dashboards
ROW: 99.2% | uptime (excluding downtime)
ROW: 1 | customer who understands the product
POST: A customer | "We bought it by accident and now we can't find where to stop."
LINK: /values | Our values | There were six. Now there are four
LINK: /careers | Careers | We're a family. Please bring references
LINK: gazette.city | In the news | Check the share price before you apply`,
			'/values': `TITLE: Our values
LOOK: corp
EMOJI: 💠
# Our values
- **Transparency.** We can't say more about this.
- **Balance.** Work and life, in that order.
- **Courage.** Someone has to tell the sixth floor about the printer.
- **Growth.** The share price, the head count, the thing in the fridge.
~ Honesty was removed in the last review. So was Fun, for budget reasons.`,
			'/careers': `TITLE: Careers at Spire
LOOK: corp
EMOJI: 🪜
# Join us
ITEM: Junior Synergist | Competitive | You'll synergise. If you have to ask, please don't.
ITEM: Head of Chairs | Very competitive | There are 900 people and 880 chairs. You see the job.
ITEM: Person Who Knows How It Works | Name your price | Urgent. The last one retired in the middle of a sentence.
We offer fruit. The fruit is on Wednesdays. By Wednesday afternoon it's a memory.
To apply for a job that exists, go to The Office and ask someone who looks tired.`
		}
	},
	{
		address: 'sultanofkebab.city',
		category: 'firms',
		blurb: 'Good menu. Read table 2.',
		pages: {
			'': `TITLE: Sultan of Kebab
TAGLINE: Open until the last person in the city has gone home
LOOK: sale
EMOJI: 🥙
SHOUT: EXTRA CHIPS FOR ANYONE WHO NEEDS THEM *** YOU KNOW IF YOU NEED THEM *** WE KNOW TOO
ITEM: The Small Sultan | $6 | It's not small
ITEM: The Sultan | $9 | Two hands
ITEM: The Whole Dynasty | $19 | Do not eat this alone
ITEM: Chips | $3 | Free if you're crying
ITEM: Garlic sauce | $1 | Made here. By us. Every day. Please stop asking
LINK: /table-2 | About table 2 | It's reserved
LINK: /sauce | About the sauce | There's nothing to say`,
			'/table-2': `TITLE: Table 2
LOOK: sale
EMOJI: 💛
# About table 2
Two people broke up at table 2. It was raining. They split the bill, which was the worst bit.
Four months later they both came in for chips on the same night, by themselves. There was one table free.
So table 2 is reserved. If they come in, it's theirs. If you want to sit there, you may, but you have to order for two.
SNAIL`,
			'/sauce': `TITLE: The sauce
LOOK: sale
EMOJI: 🧄
# The sauce
The sauce is an old family recipe.
It is **our** family. It is **our** recipe.
We've never heard of Pasha Grill, and we don't own a hat.
// ok who put this page up. take it down. yusuf TAKE IT DOWN`
		}
	},
	{
		address: 'cityhall.city',
		category: 'firms',
		blurb: 'Bring sandwiches. If you get to the end, tell me what the stamp looks like.',
		pages: {
			'': `TITLE: City Hall Online
TAGLINE: Serving {city} between 10:00 and 10:45
LOOK: wiki
EMOJI: 🏛️
# How can we help you today?
LINK: /complain | I want to complain |
LINK: /pay | I want to pay for something |
LINK: /nothing | I don't want anything |`,
			'/complain': `TITLE: Complaints
LOOK: wiki
EMOJI: 🏛️
# Complaints
To complain, you need form 27B. To get form 27B, you need to show that you've complained before.
LINK: /form-27b | I'd like form 27B |
LINK: /complain/about-this | I'd like to complain about this |`,
			'/complain/about-this': `TITLE: Complaints about complaints
LOOK: wiki
EMOJI: 🏛️
# Complaints about complaints
Thank you. This has been counted as a complaint. You've now complained before.
LINK: /form-27b/granted | Then I'd like form 27B |`,
			'/form-27b': `TITLE: Form 27B
LOOK: wiki
EMOJI: 🏛️
# Form 27B
Our records show you've never complained. You must be very happy. Congratulations.
LINK: /complain | Back to Complaints |`,
			'/form-27b/granted': `TITLE: Form 27B
LOOK: wiki
EMOJI: 📄
# Form 27B: the form
**Question 1.** Is this form for you?
LINK: /form-27b/stamp | Yes |
LINK: /nothing | It's for a friend |`,
			'/form-27b/stamp': `TITLE: Form 27B
LOOK: wiki
EMOJI: 📄
# Form 27B: nearly there
Your form needs a stamp. The stamp is kept by Pamela, third floor. Pamela is at lunch.
LINK: /form-27b/lunch | Wait for Pamela |
LINK: /form-27b/stamp/myself | Stamp it myself |`,
			'/form-27b/stamp/myself': `TITLE: Oh no
LOOK: wiki
EMOJI: 🚨
# You touched Pamela's stamp
Please return to the start. We won't say anything if you don't.
LINK: cityhall.city | Return to the start |`,
			'/form-27b/lunch': `TITLE: Pamela
LOOK: cute
EMOJI: 🖋️
# Pamela is back from lunch
She looks at your form for a long time.
"You waited," she says. "They always touch the stamp."
She stamps it. The stamp is a picture of a very small duck. Your complaint has been accepted. It's the first one since the building opened, and nobody knows what happens now.
BIG: 🦆
SIGN: **APPROVED.** Keep this page for your records.
CLAIM: pamela | Take your copy
SNAIL
LEARN: logic 3`,
			'/pay': `TITLE: Payments
LOOK: wiki
EMOJI: 💳
# Payments
Your balance is **$0.00**. Would you like to pay it?
LINK: /pay/thanks | Pay $0.00 |`,
			'/pay/thanks': `TITLE: Thank you
LOOK: wiki
EMOJI: 🧾
# Payment received
Thank you for your payment of $0.00. There's a processing fee of $0.00. A receipt has been sent to a filing cabinet.
The mayor has asked us to say that people like you keep this city running.
LINK: cityhall.city | Back to the front desk |`,
			'/nothing': `TITLE: Nothing
LOOK: wiki
EMOJI: 🏛️
# You don't want anything
That's rare. Most people who come here want something and leave without it. You came for nothing and you're getting it.
Have a good day, {name}.`
		}
	},
	{
		address: 'whatareyou.city',
		category: 'waste',
		blurb: 'Tells you which bit of the street you are. I was a bollard. It stung, but it was fair.',
		pages: {
			'': `TITLE: Which Street Furniture Are You?
TAGLINE: The only quiz that has never been wrong
LOOK: cute
EMOJI: 🚦
WIDGET: quiz`
		}
	},
	{
		address: 'knowitall.city',
		category: 'useful',
		blurb: 'The encyclopedia. Anybody can write in it, and you can tell.',
		pages: {
			'': `TITLE: Knowitall
TAGLINE: The encyclopedia of {city} that anyone can edit, so please don't
LOOK: wiki
EMOJI: 📚
# Today's articles
LINK: /duck-pond | The duck pond | Depth disputed
LINK: /croissant | The Great Croissant Incident | One of our longest
LINK: /mayor | The Mayor | Locked after an argument
LINK: /parrot | The town hall parrot | Contains language
LINK: /internet | The city's internet | How this gets to you
SIGN: We need $3 from every reader. Last year we got $3.`,
			'/duck-pond': `TITLE: The duck pond
LOOK: wiki
EMOJI: 🦆
# The duck pond
The **duck pond** is a pond in City Park. It is forty centimetres deep [disputed by a man who dived].
## History
It was dug by hand in 1902 to put out a fire that had already gone out. The ducks came by themselves.
## The ducks
There are between 30 and 34 ducks. One of them is said to [[theduckknows.city|know things]]. The article about her was deleted by a user with no account and wet hands.
LEARN: logic 2`,
			'/croissant': `TITLE: The Great Croissant Incident
LOOK: wiki
EMOJI: 🥐
# The Great Croissant Incident
The **Great Croissant Incident** was a queue that lasted two days.
A bakery on the high street put up a sign that said "LAST CROISSANT". It was the name of the shop next door's band, who were playing that night. By noon there were 400 people.
A man called Dieter reached the front after 31 hours and asked for a roll. He's still spoken of.
Three couples met in the queue. One is [[homepages.city/keith-and-linda|no longer together]].
LEARN: logic 2`,
			'/mayor': `TITLE: The Mayor
LOOK: wiki
EMOJI: 🎖️
# The Mayor
The **Mayor** of {city} is the mayor of {city}.
~~He's very handsome~~ [removed] ~~He's fairly handsome~~ [removed] He has a face.
He's known for promising to fix the trams [when?] and for opening things with scissors that are too big.
This page is locked because it was edited 212 times in one night from inside City Hall.`,
			'/parrot': `TITLE: The town hall parrot
LOOK: wiki
EMOJI: 🦜
# The town hall parrot
A **parrot** has lived on the town hall clock on and off for some years. It escaped from a sailor, or a divorce lawyer. Sources differ, and so does its vocabulary.
## Things it has said
- "Objection."
- "Not in front of the children, Brenda."
- "Forty percent."
- A word that we've agreed not to print
Its feud with [[pigeonwatch.city/gerald|Gerald]] is covered elsewhere.
LEARN: logic 2`,
			'/internet': `TITLE: The city's internet
LOOK: wiki
EMOJI: 🔌
# The city's internet
All of {city}'s web comes through **one cable** under Depot Road. It's looked after by a woman named Greta, who has asked people not to dig.
Nobody knows how many sites there are. New ones turn up when people go looking for them. If you type an address that ought to exist, it usually does.
A man named [[repository.city|Norbert]] keeps a list. Some say there's [[thelastpage.city|a last page]].
LEARN: hacking 3`
		}
	},
	{
		address: 'chair.city',
		category: null,
		blurb: '',
		pages: {
			'': `TITLE: chair
LOOK: plain
EMOJI: 🪑
BIG: 🪑
chair
// this is the good chair. the other one is at /other-chair`,
			'/other-chair': `TITLE: other chair
LOOK: plain
EMOJI: 🛋️
BIG: 🛋️
So you typed that in to see. There *is* another chair.
Sit down. You've been clicking for ages.
SNAIL`
		}
	},
	{
		address: 'thelastpage.city',
		category: null,
		blurb: '',
		pages: {
			'': `TITLE: The Last Page
LOOK: plain
EMOJI: 🔚
# This is the last page of the web.
There's nothing after this. You've seen it all. Well done.
You can go outside now.
// it isn't. /after`,
			'/after': `TITLE: The page after the last page
LOOK: amber
EMOJI: 🌃
# All right. You're the sort who checks.
PIC: park:night | It's nice out, though. We weren't lying about that bit.
There's always one more. That's the secret, and it isn't much of one. Somebody makes a page at night because they've got something to say about [[benches.city|benches]], and then somebody else finds it.
If you think there ought to be a site about something, type its address and see.
SNAIL`
		}
	}
];
