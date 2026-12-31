import type { Site, SiteContext } from './types';

const solved = (ctx: SiteContext) => ctx.flags.has('zero-line');

/**
 * The Zero Line: a story spread over five sites, for whoever goes looking.
 * nightbus.city → homepages.city/ines → camera 13 on cams.city between 2 and 4
 * at night (the address is on the front of the bus) → laststop.city, which asks
 * what was left behind → lostproperty.city/shelf-b has it. The end pays, and
 * changes Ines's page.
 */
export const ZERO_LINE_SITES: readonly Site[] = [
	{
		address: 'nightbus.city',
		category: 'city',
		blurb: 'Bus fans. Gentle people. Do not mention line 0.',
		pages: {
			'': `TITLE: Night Bus Society
TAGLINE: For people who like a bus after dark
LOOK: forum
EMOJI: 🚌
We are eleven people who ride the night buses of {city} and write down what we see. Membership is free. You need a thermos.
LINK: /lines | The lines | All of them, with our marks out of ten
LINK: /sightings | Sightings | Unusual buses, foxes on buses
LINK: /rules | Society rules | There are four
Next meeting: top deck, line N3, 01:15, at the front.`,
			'/lines': `TITLE: The lines
LOOK: forum
EMOJI: 🚌
# Night lines of {city}
ROW: Line | From and to | Our mark
ROW: N1 | The stadium to the hospital | 7. Good seats. Sad stop at the end.
ROW: N3 | City Park to the docks | 9. The bend by the river, all lit up. Bring someone.
ROW: N4 | Goes in a circle | 6. Warm. Some people ride it all night. We say hello to them.
ROW: N9 | The bars to everywhere | 4. Sick bag recommended.
ROW: 0 | | *Taken off the list. Please don't write in about it.*
// People keep asking about 0. Ines rode it. It's on her page if she never took it down: homepages.city/ines`,
			'/sightings': `TITLE: Sightings
LOOK: forum
EMOJI: 🦊
# Sightings
POST: Colin | Fox on the N3, upper deck. Got on at the park, off at the fish market. Knew exactly what he was doing.
POST: Bev | Man asleep on the N4 with a full wedding cake on his lap. Top tier missing.
POST: Colin | Fox again. Has a favourite seat.
POST: Marguerite | Depot Road, gone two in the morning. A bus at the old stop with its lights on. No number, just a word on the front. There's been no service from there since the depot shut.
POST: Bev | Marguerite, we've talked about this.
POST: Marguerite | I know what I saw. The camera there still works. Look for yourselves.
POST: Colin | Fox didn't get on that one. Fox stood well back.`,
			'/rules': `TITLE: Society rules
LOOK: forum
EMOJI: 📋
# Rules
- Thank the driver.
- The front seat upstairs is shared. Twenty minutes each.
- If somebody's crying, offer tea. Don't ask.
- We don't discuss line 0 at meetings. It upsets Ines, and she makes the sandwiches.`
		}
	},
	{
		address: 'homepages.city/ines',
		title: "Ines's page",
		category: null,
		blurb: '',
		pages: {
			'': (ctx) =>
				solved(ctx)
					? `TITLE: Ines's page
TAGLINE: about buses, mostly
LOOK: garden
EMOJI: ☂️
SIGN: **Updated.** I haven't written that word in eleven years.
# It came back
On Tuesday there was a parcel on my step. No stamp. Inside was my red umbrella, dry, and a bus ticket with the right change taped to it.
I don't know who went and asked. Whoever you are, you must have been up very late.
Dad drove that line for twenty years. The night he didn't come home I left it on his seat, so he'd have something for the rain. I've been angry about an umbrella for eleven years. It's easier than the other thing.
I'm riding the N3 on Friday. I'm bringing sandwiches. If you see an old woman with a red umbrella on a dry night, that's me.
BIG: ☂️
COUNTER: 000214`
					: `TITLE: Ines's page
TAGLINE: about buses, mostly
LOOK: garden
EMOJI: 🚏
SIGN: Last updated eleven years ago.
# Line 0
People ask, so here it is once.
My dad drove the last bus of the night. It wasn't on the timetable. It was for whoever had missed everything else: cooks, nurses, people who'd had a row. He called it line 0 because it didn't count.
One night the bus came back to the depot and he wasn't on it. They closed the line the week after, and then the depot.
I still see it. Only at the old stop on Depot Road, and only between two and four in the morning. It doesn't have a number on the front. It has an address.
I never dared to go there. If you do, it'll ask you what I left on his seat. I handed in a form about it at the lost property office, so somebody has it written down.
I'm not going to say it here. It should be somebody who bothered to look.
COUNTER: 000213
// dad if you can read this the sandwiches were cheese`
		}
	},
	{
		address: 'lostproperty.city',
		category: 'useful',
		blurb: 'Where your other glove is.',
		pages: {
			'': `TITLE: City Lost Property Office
TAGLINE: It's here. Everything is here
LOOK: wiki
EMOJI: 🧤
# Handed in lately
ROW: Item | Found | Note
ROW: Glove, left | N3 | We have 212 of these
ROW: Glove, left | N3 | 213
ROW: Set of teeth, upper | The Brass Monkey | Smiling
ROW: Cello | N9 | How
ROW: Wedding cake, top tier | N4 | Owner to describe filling
ROW: Pet snail | Library café | Returned to Norbert
ROW: Urn | City Park | We called. They said keep it
Things nobody has asked for in ten years are moved to Shelf B. Shelf B isn't online.
SNAIL
// it is though. /shelf-b. somebody asked for a password and we never got round to it`,
			'/shelf-b': `TITLE: Shelf B
LOOK: wiki
EMOJI: 📦
# Shelf B
Nobody has asked for these in ten years.
ROW: Item | Found | Note
ROW: Trombone | N1 | Someone plays it at night. We've stopped checking
ROW: Letter, sealed | N4 | "Open when you're ready." We're not
ROW: Umbrella, red, lady's | Line 0, driver's seat | Form filled in by daughter. Never collected. Handed in again every year, same date, by a driver. Always dry
ROW: Shoe, child's | N1 | He'll be 30 now
ROW: Jar, empty | N9 | Labelled "do not open". It was open
LEARN: logic 3`
		}
	},
	{
		address: 'laststop.city',
		title: 'LAST STOP',
		category: null,
		blurb: '',
		pages: {
			'': (ctx) =>
				solved(ctx)
					? `TITLE: LAST STOP
LOOK: amber
EMOJI: 🚌
You've been let on. Mind the step.
LINK: /log | The driver's log | It's open at tonight's page`
					: `TITLE: LAST STOP
LOOK: amber
EMOJI: 🚌
CODE: LINE 0
CODE: NOT IN SERVICE
CODE:
CODE: You're early, or you're lost. Both are fine.
CODE: I only stop for people who know what she left on my seat.
ASK: zero-line | What did she leave?`,
			'/log': (ctx) =>
				solved(ctx)
					? `TITLE: The driver's log
LOOK: amber
EMOJI: 📓
# Line 0, driver's log
CODE: 02:04  Depot Road. One on. Cook from the noodle place. Slept.
CODE: 02:31  Hospital. Nurse. Paid twice, wouldn't take it back.
CODE: 02:50  River bend. Stopped so they could look at it. Not on the timetable. I am the timetable.
CODE: 03:12  Couple who'd had a row. Different seats.
CODE: 03:26  Same seat.
CODE: 03:58  Nobody left. There's an umbrella on my seat. It isn't raining. That girl.
CODE:
CODE: I kept going. That's all that happened. Somebody has to be the one after the last one.
CODE:
CODE: 04:00  {name}. Asked about the umbrella. Took the trouble.
CODE:        Fare refunded, with interest. I've kept your change a long time.
I'll drop the umbrella off on my way. Tell Ines cheese was right.
BIG: ☂️
SNAIL`
					: `TITLE: LAST STOP
LOOK: amber
EMOJI: 🚌
CODE: Tickets, please.
LINK: laststop.city | Back to the door |`
		}
	}
];
