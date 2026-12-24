/**
 * The marks: businesses and strangers outside your life that Blackout can go
 * after, with what's in their files. Authored data; ids are stored (what you
 * took, contracts), so rewording is free but changing an id strands rows.
 * A file's `secret` is the point of it in a line; the Vault only shows the file.
 */
import type { Tier } from './hacking';
import { seeded } from './news';

export interface MarkFile {
	name: string;
	title: string;
	secret: string;
	body: string;
}

export interface Mark {
	id: string;
	name: string;
	tier: Tier;
	/** What they are, in a line. */
	about: string;
	files: readonly MarkFile[];
}

/** The box to practise on: nothing in it is real, nothing comes of it. */
export const PRACTICE_MARK: Mark = {
	id: 'practice',
	name: 'TRAINING-BOX',
	tier: 1,
	about: 'A machine left open for beginners. Nothing you take is real, and nobody comes looking.',
	files: [
		{
			name: 'readme.txt',
			title: 'readme.txt',
			secret: 'You can do this.',
			body: 'Take what you came for. Clean the logs. Leave before they find you.\n\nMost people get caught because they wanted one more file.'
		}
	]
};

export const MARKS: readonly Mark[] = [
	// ── Soft ──
	{
		id: 'vape',
		name: 'Cloud Nine Vape & Phone Repair',
		tier: 1,
		about: 'Three shops, two services, one very tired manager.',
		files: [
			{
				name: 'flavours_FINAL_v7.xlsx',
				title: 'The flavour list',
				secret: 'Every flavour is the same flavour.',
				body: 'SKU  NAME              ACTUAL CONTENTS\n001  Arctic Mango      house mix\n002  Blue Razz Thunder house mix\n003  Grandma\'s Custard house mix (yellow)\n004  Midnight Tobacco  house mix (brown)\n005  Unicorn Tears     house mix, glitter\n\nNOTE TO STAFF: if a customer says they can tell the difference, agree with them.'
			},
			{
				name: 'repairs.log',
				title: 'Repair notes',
				secret: 'They fix phones by turning them off and on again.',
				body: 'Mon  cracked screen     told him it was the motherboard. $140\nTue  won\'t charge       lint. charged $90 for lint\nWed  "it\'s slow"        turned it off and on. $60\nThu  water damage       rice. she brought the rice. $45\nFri  haunted            sold her a case'
			}
		]
	},
	{
		id: 'lettings',
		name: 'Brenner & Son Lettings',
		tier: 1,
		about: 'A landlord with forty flats and one working boiler.',
		files: [
			{
				name: 'complaints_folder.txt',
				title: 'The complaints folder',
				secret: 'Complaints go straight to a printer that has no paper.',
				body: '"Dear Mr Brenner, the ceiling is now the floor."\n"Dear Mr Brenner, it is me again about the ceiling."\n"Dear Mr Brenner, who is the man in the airing cupboard? He says he also rents here."\n\nFwd from B. Senior: he does. $400 a month. lovely fellow'
			},
			{
				name: 'son.txt',
				title: 'About the son',
				secret: 'There is no son. He made him up to sound established.',
				body: 'People keep asking to speak to the son.\n\nTell them he is in Portugal.\n\nHe has been in Portugal for eleven years. Think of something else. Wife suggests we let him die. I am not ready for that.'
			}
		]
	},
	{
		id: 'psychic',
		name: "Madame Oriel's Psychic Line",
		tier: 1,
		about: 'She sees all, at $4.99 a minute.',
		files: [
			{
				name: 'script.doc',
				title: 'The reading script',
				secret: 'Every reading is the same page, read slowly.',
				body: '1. "I am getting a name. It begins with... a J?" (if no: "or it has a J near it.")\n2. "Someone has not been honest with you." (always works)\n3. "I see water." (wait)\n4. If they cry, slow down. $4.99/min.\n5. If they ask about the lottery, the line goes bad.'
			},
			{
				name: 'diary.txt',
				title: 'Her diary',
				secret: 'One of her predictions came true, and it scared her.',
				body: 'Told a man on Tuesday not to take the bridge. I tell everyone not to take the bridge, it fills time.\n\nHe rang back tonight. There was a lorry.\n\nHe wants to know what else I see. I told him the line was bad. I have unplugged the phone. I don\'t see anything. I have never seen anything.'
			}
		]
	},
	{
		id: 'pulse',
		name: 'PulseFit 24/7',
		tier: 1,
		about: 'The gym chain nobody has ever managed to leave.',
		files: [
			{
				name: 'cancellation_policy_INTERNAL.pdf',
				title: 'How to cancel',
				secret: 'Memberships can only be cancelled in person, at a branch that burned down.',
				body: 'To cancel, members must:\n- bring form 9 (discontinued)\n- to the Harbour Road branch (fire, 2019)\n- between 03:00 and 03:15\n- with a witness who is also a member\n\nSuccessful cancellations to date: 1. He knew the owner. We have asked him to come back.'
			}
		]
	},
	{
		id: 'dogs',
		name: 'Bark Avenue Dog Hotel',
		tier: 1,
		about: 'Five stars, for dogs. The owners pay by the night, and by the pillow.',
		files: [
			{
				name: 'guests.csv',
				title: 'The guest book',
				secret: 'The dogs have a group rating system for their owners.',
				body: 'Biscuit    sleeps on staff. owner calls 6x daily. 2/10 (owner)\nPrincess   bit the vet. we all wanted to. 10/10\nColin      not a dog. we are fairly sure. pays on time\nDuke       cried until 4am. so did Kev from nights. they are friends now\nMr Pickles escaped. came back with money'
			}
		]
	},
	// ── Hardened ──
	{
		id: 'guru',
		name: 'Chase Sterling, Wealth Coach',
		tier: 2,
		about: 'Forty thousand followers, a rented car, and a course for $997.',
		files: [
			{
				name: 'car_hire.pdf',
				title: 'The car',
				secret: 'The sports car is hired by the hour. He films a month of videos in one afternoon.',
				body: 'HIRE: 2 hours\nEXTRAS: 6 shirts, 1 watch (display model, no battery)\nCUSTOMER NOTES: asked if he could "just sit in the helicopter as well". Told him that is a different company.'
			},
			{
				name: 'bank_convo.txt',
				title: 'Talking to the bank',
				secret: 'He is $61,000 in debt and lives with his aunt.',
				body: 'BANK: We are calling about the overdraft.\nCS: I don\'t see it as an overdraft. I see it as a mindset.\nBANK: It is $61,000.\nCS: And what if it was a million?\nBANK: That would be worse.\nCS: See, that\'s scarcity thinking. My aunt is calling me, I have to go.'
			}
		]
	},
	{
		id: 'clinic',
		name: 'Lumière Aesthetics',
		tier: 2,
		about: 'A clinic where the whole city goes to look like they have not been.',
		files: [
			{
				name: 'before_after.txt',
				title: 'Before and after',
				secret: 'The "before" and "after" photos are of twins.',
				body: 'Casting call: identical twins, one of them tired.\n\nMUST: stay up two nights (one twin). Both twins paid the same. Last time the tired one found out he was the tired one and there was a scene in reception.'
			},
			{
				name: 'vip.txt',
				title: 'The VIP list',
				secret: 'The mayor has a standing appointment under the name "Mr Smooth".',
				body: 'Mr Smooth      every 6 weeks. back entrance. hums during\nThe Weatherman forehead. cannot look surprised on air anymore. nobody has noticed\nMrs B.         comes for the coffee. has never had anything done. 9 years\nJudge H.       wants to look "fairer". took it literally'
			}
		]
	},
	{
		id: 'parking',
		name: 'CityPark Enforcement',
		tier: 2,
		about: 'They clamp first and put the sign up later.',
		files: [
			{
				name: 'targets_q3.ppt',
				title: 'Quarterly targets',
				secret: 'Wardens win a holiday for clamping an ambulance.',
				body: 'SLIDE 4: STRETCH GOALS\nHearse ............ 50 points\nAnother warden .... 75 points\nAmbulance (parked)  Tenerife\n\nSLIDE 5: "But it was moving" is not an excuse, it is an opportunity.'
			},
			{
				name: 'meter_firmware.md',
				title: 'About the meters',
				secret: 'The meters run eleven percent fast.',
				body: 'An hour is a feeling. Our meters feel it in 53 minutes and 24 seconds.\n\nIf asked by the council: relativity.'
			}
		]
	},
	{
		id: 'talent',
		name: 'Paragon Talent Agency',
		tier: 2,
		about: 'They make stars. They also make up most of the stars\' stories.',
		files: [
			{
				name: 'couple_contract.pdf',
				title: 'The contract',
				secret: "The city's favourite celebrity couple have met twice.",
				body: 'The PARTIES agree to be IN LOVE from March to the end of the tour.\n\n4.2 Hand-holding: outdoors only.\n4.3 One (1) argument, in a restaurant, by a window.\n4.4 Neither PARTY shall catch FEELINGS. See 4.5.\n4.5 In the event of FEELINGS, notify the agency in writing within 48 hours.\n\n[handwritten] 4.5 — M., it has been six weeks, I am notifying you'
			}
		]
	},
	// ── Fortress ──
	{
		id: 'bank',
		name: 'Halloran Private Bank',
		tier: 3,
		about: 'For money too old and too quiet for an ordinary bank.',
		files: [
			{
				name: 'dormant_accounts.enc',
				title: 'The dormant accounts',
				secret: 'The bank has been running for years on the money of people who died and were never told on.',
				body: 'ACCOUNT 0041  last seen 1974. balance grows. we send a card every Christmas\nACCOUNT 0077  last seen 1981. sends a card back\n\nMemo, partners only: nobody is to look into 0077. The handwriting is the same. We have checked. We are not going to check again.'
			},
			{
				name: 'partners_lunch.txt',
				title: "Notes from the partners' lunch",
				secret: 'Old Halloran keeps the real ledger in his hat.',
				body: 'Item 1. The regulator. (laughter)\nItem 2. The hat. It was agreed that a hat is not a filing system. Mr Halloran did not agree. Mr Halloran left, with the hat, and therefore with the bank.\nItem 3. Finding Mr Halloran.'
			}
		]
	},
	{
		id: 'veyra',
		name: 'Veyra Biotech',
		tier: 3,
		about: 'Glass, money and a drug that is always one year away.',
		files: [
			{
				name: 'trial_9_results.enc',
				title: 'Trial nine',
				secret: 'The miracle drug does nothing. The placebo works.',
				body: 'GROUP A (drug): no change.\nGROUP B (sugar): better sleep, better skin, two marriages saved, one man can now whistle.\n\nWe repeated it. We repeated it with different sugar.\n\nLEGAL: under no circumstances may we sell sugar.\nMARKETING: hold on'
			},
			{
				name: 'floor_minus_4.txt',
				title: 'Floor minus four',
				secret: 'There is a floor the lift does not list, and someone has been ordering lunch to it.',
				body: 'Facilities: who is ordering to B4? There is no B4.\nCatering: they always tip.\nFacilities: what do they order?\nCatering: one soup. two spoons.\nFacilities: ok. ok. keep sending the soup.'
			}
		]
	},
	{
		id: 'aegis',
		name: 'Aegis Civic Systems',
		tier: 3,
		about: 'They run the city\'s cameras. They would rather you did not know that.',
		files: [
			{
				name: 'watchlist_export.enc',
				title: 'The watchlist',
				secret: 'The city is watching four thousand people, and nine hundred of them are pigeons.',
				body: 'SUBJECT 0012  male, 40s. buys milk daily. TOO MUCH MILK\nSUBJECT 0419  pigeon\nSUBJECT 0420  pigeon (associate of 0419)\nSUBJECT 1188  asked for "a table with a view of the door"\nSUBJECT 2231  has never once looked at a camera. how\nSUBJECT 2232  this one is me. who added me. Greg?'
			},
			{
				name: 'night_shift.log',
				title: 'The night shift',
				secret: 'The operators know everyone in the city by their walk, and have started to care about them.',
				body: '02:10  Umbrella Man is out. no umbrella tonight. worried\n02:44  he is fine, he bought one\n03:05  the two from the bench are back on the bench. they are holding hands. finally. whole room clapped\n03:30  supervisor asked what the clapping was. told her a drill'
			}
		]
	},
	{
		id: 'ace',
		name: 'The Gilded Ace, back office',
		tier: 3,
		about: 'The casino behind the casino. They count everything, twice.',
		files: [
			{
				name: 'comps.enc',
				title: 'The comps list',
				secret: 'The house keeps one customer winning on purpose, because everyone comes to watch him.',
				body: 'LUCKY PETE: let him have Tuesdays.\n\nHe thinks it is the shirt. Do not tell him it is not the shirt. Wardrobe: we need a second shirt, same one, he is wearing it out.\n\nTakings on Tuesdays without Pete: down 31%. Pete is not lucky. Pete is staff. Nobody has told Pete.'
			}
		]
	}
];

export function getMark(id: string | null | undefined): Mark | null {
	if (id === PRACTICE_MARK.id) return PRACTICE_MARK;
	return MARKS.find((m) => m.id === id) ?? null;
}

/** How many marks of each tier are worth a go on a day. */
const MARKS_PER_TIER = 2;

/** The marks up today: a couple of each tier, changing daily. */
export function marksToday(gameId: number, day: number): Mark[] {
	return ([1, 2, 3] as const).flatMap((tier) => {
		const rand = seeded('hack-marks', gameId, day, tier);
		return MARKS.filter((m) => m.tier === tier)
			.map((mark) => ({ mark, order: rand() }))
			.sort((a, b) => a.order - b.order)
			.slice(0, MARKS_PER_TIER)
			.map((m) => m.mark);
	});
}

/**
 * What's in a person's private file when the Content LLM can't write it.
 * `{char}` is filled in.
 */
export const PERSONAL_FALLBACKS: Record<string, readonly { secret: string; body: string }[]> = {
	messages: [
		{
			secret: '{char} has been offered a job in another city, and has not told anyone.',
			body: '[23:12] {char}: they said yes\n[23:12] {char}: they want me there in the spring\n[23:14] Sam: WHAT. does anyone know\n[23:15] {char}: you\n[23:15] {char}: just you\n[23:19] Sam: are you going to take it\n[23:31] {char}: I keep walking round the flat touching things'
		},
		{
			secret: '{char} never sent the money back, and has let someone else take the blame for it.',
			body: '[00:41] {char}: are you awake\n[00:44] Jo: now I am\n[00:45] {char}: you know the money that went missing\n[00:45] Jo: the thing they sacked Ben for?\n[00:52] {char}: yeah\n[00:58] Jo: no. tell me no\n[01:03] {char}: I was going to put it back'
		}
	],
	notes: [
		{
			secret: '{char} has written the same apology forty times and never sent it.',
			body: 'Draft 41.\n\nI know it has been six years. I know you moved. I am not writing so you will write back.\n\nI should have come to the hospital. I sat in the car park. I had flowers. I gave them to a man who was crying by the ticket machine and I drove home and told everyone the traffic was bad.\n\nDo not send this one either.'
		},
		{
			secret: '{char} keeps a list of everyone who has been kind to them, in case it runs out.',
			body: 'PEOPLE WHO WERE NICE THIS MONTH\n- woman on the bus (scarf)\n- the man at the till, he said "see you tomorrow" like he meant it\n- nobody Tuesday\n- nobody Wednesday\n- the neighbour held the door. counts\n\nLast month was longer.'
		}
	],
	searches: [
		{
			secret: '{char} secretly plans to disappear for a while.',
			body: '[01:12] cheap flights one way\n[01:13] cheap flights one way tomorrow\n[01:20] do you need to tell work\n[01:26] how long until someone reports you missing\n[01:31] can cats be left with neighbours\n[01:32] neighbour allergic to cats what now\n[01:48] cat passport\n[02:10] flights for two one is a cat'
		},
		{
			secret: '{char} once won an award for something someone else made.',
			body: '[03:02] can you give an award back\n[03:03] can you give an award back anonymously\n[03:09] how do people find out who really made something\n[03:15] is it a crime if they never asked\n[03:16] is it a crime if they did ask\n[03:40] what to say when someone asks how you made it'
		}
	]
};
