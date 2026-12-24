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
	/** Machines only they would have on the network. */
	rooms?: readonly string[];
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
		rooms: ['The flavour mixer', 'Repair bench'],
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
		rooms: ['The one boiler', 'Complaints printer'],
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
		rooms: ['The $4.99 line', 'Crystal ball (bluetooth)'],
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
		rooms: ['Turnstile', 'Treadmill 6'],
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
		rooms: ['Kennel cam', 'Pillow warmer'],
		files: [
			{
				name: 'guests.csv',
				title: 'The guest book',
				secret: 'The dogs have a group rating system for their owners.',
				body: 'Biscuit    sleeps on staff. owner calls 6x daily. 2/10 (owner)\nPrincess   bit the vet. we all wanted to. 10/10\nColin      not a dog. we are fairly sure. pays on time\nDuke       cried until 4am. so did Kev from nights. they are friends now\nMr Pickles escaped. came back with money'
			}
		]
	},
	{
		id: 'kebab',
		name: 'Sultan of Kebab',
		tier: 1,
		about: 'Open until the last person in the city has gone home.',
		rooms: ['The big spit', 'Sauce fridge'],
		files: [
			{
				name: 'the_sauce.txt',
				title: 'The sauce',
				secret: 'The secret sauce is a rival\'s sauce, bought at full price.',
				body: 'Every Thursday, 07:00. Wear the hat. Go to Pasha Grill. Ask for 40 garlic sauces. If they ask, it is a christening.\n\nThey asked. It is now nine christenings. They have sent a card.'
			},
			{
				name: 'regulars_3am.txt',
				title: 'The three o\'clock regulars',
				secret: 'The owner keeps a list of who cries at the counter, and gives them extra chips.',
				body: 'Tall Guy         crying = extra chips\nThe Nurse        never pays. she thinks she does\nCouple, table 2  broke up here. got back together here. table 2 is reserved\nSuit             says he is not lonely. extra chips'
			}
		]
	},
	{
		id: 'driving',
		name: 'Clutch Driving School',
		tier: 1,
		about: 'Pass first time, or pass out trying.',
		rooms: ['Dashcam 2', 'The other pedal'],
		files: [
			{
				name: 'instructor_notes.txt',
				title: 'Notes from the instructor',
				secret: 'The instructor himself never passed the test.',
				body: 'L. Moss     stalls, apologises to the car\nP. Adeyemi  excellent. frightening\nMrs Gould   lesson 212. we just go to the sea now\nMe          test number 7 on Friday. told the students it is a "conference"'
			}
		]
	},
	{
		id: 'escape',
		name: 'Locked In! Escape Rooms',
		tier: 1,
		about: 'Sixty minutes to get out. Most people do.',
		rooms: ['Room 4', 'The fake door'],
		files: [
			{
				name: 'room_4.txt',
				title: 'About room four',
				secret: 'Someone has been in room four since February, and likes it.',
				body: 'Group of five went in. Four came out. We have offered hints.\n\nHe says he is close. He has asked for a kettle.\n\nUpdate: he is now a puzzle. Customers have to get the code from him. Rating went up to 4.9.'
			}
		]
	},
	// ── Hardened ──
	{
		id: 'guru',
		name: 'Chase Sterling, Wealth Coach',
		tier: 2,
		about: 'Forty thousand followers, a rented car, and a course for $997.',
		rooms: ['Teleprompter', "Aunt's printer"],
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
		rooms: ['Waiting room screen', 'The good mirror'],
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
		rooms: ['Meter 0412', 'The clamp van'],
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
		rooms: ['Red carpet planner', 'Rumour desk'],
		files: [
			{
				name: 'couple_contract.pdf',
				title: 'The contract',
				secret: "The city's favourite celebrity couple have met twice.",
				body: 'The PARTIES agree to be IN LOVE from March to the end of the tour.\n\n4.2 Hand-holding: outdoors only.\n4.3 One (1) argument, in a restaurant, by a window.\n4.4 Neither PARTY shall catch FEELINGS. See 4.5.\n4.5 In the event of FEELINGS, notify the agency in writing within 48 hours.\n\n[handwritten] 4.5 — M., it has been six weeks, I am notifying you'
			}
		]
	},
	{
		id: 'weather',
		name: 'Channel 6 Weather Desk',
		tier: 2,
		about: 'Right half the time, and very sure of it.',
		rooms: ['The green wall', 'Cloud machine'],
		files: [
			{
				name: 'forecast_method.docx',
				title: 'How it is done',
				secret: 'The forecast comes from the weatherman\'s knee.',
				body: 'LEFT KNEE: rain.\nRIGHT KNEE: wind.\nBOTH KNEES: call the coastguard.\n\nThe satellite was cancelled in 2017 to pay for the knee insurance. We have been more accurate since.'
			},
			{
				name: 'viewer_mail.txt',
				title: 'Letters from a viewer',
				secret: 'One viewer has been planning her wedding around the forecast for four years, and it is him she wants to marry.',
				body: '"Dear Channel 6, you said sun on the 14th. I have booked a tent."\n"Dear Channel 6, it rained. The groom and I agree it was for the best."\n"Dear Channel 6, I am free on the 9th, whatever the weather. Are you?"\n\n[pinned to the wall. he has drawn a small sun on it]'
			}
		]
	},
	{
		id: 'storage',
		name: 'KeepSafe Self Storage',
		tier: 2,
		about: 'Eight hundred locked doors and no questions.',
		rooms: ['Unit 113', 'The humming one'],
		files: [
			{
				name: 'units.csv',
				title: 'What people keep',
				secret: 'Unit 113 pays for itself, and nobody rented it.',
				body: '041  one chair. visited daily\n077  ex-husband\'s golf clubs. ex-husband has unit 078, also looking for them\n102  a whole living room, set up exactly. she watches TV there on Sundays\n113  no contract. payments arrive in coins. lock is on the inside\n140  empty. he says it is "for later"'
			}
		]
	},
	{
		id: 'dating',
		name: 'Forever & Co. Matchmaking',
		tier: 2,
		about: 'Hand-picked love, from $3,000 a match.',
		rooms: ['The algorithm', 'Table for two'],
		files: [
			{
				name: 'the_algorithm.txt',
				title: 'The algorithm',
				secret: 'The algorithm is a woman called Doreen, and she has never been wrong.',
				body: 'INVESTORS: could we see the algorithm?\nCEO: it is proprietary.\nINVESTORS: we can hear it knitting.\n\nSuccess rate before Doreen: 9%.\nSuccess rate with Doreen: 100%.\nDoreen has asked for a chair with arms. GIVE HER THE CHAIR.'
			},
			{
				name: 'unmatched.csv',
				title: 'The ones she won\'t match',
				secret: 'Doreen keeps one client back, because she wants him for her sister.',
				body: 'Client 88   "not until he phones his mother"\nClient 104  "she is happy. she only thinks she is not"\nClient 131  "no." (no reason given. we do not ask)\nClient 140  "mine. for Joyce. Thursday"'
			}
		]
	},
	// ── Fortress ──
	{
		id: 'bank',
		name: 'Halloran Private Bank',
		tier: 3,
		about: 'For money too old and too quiet for an ordinary bank.',
		rooms: ['The hat', 'Christmas card printer'],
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
		rooms: ['Lift B4', 'Sugar store'],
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
		rooms: ['Pigeon index', 'Camera 2232'],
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
		rooms: ['Table nine', "Pete's shirt (tracker)"],
		files: [
			{
				name: 'comps.enc',
				title: 'The comps list',
				secret: 'The house keeps one customer winning on purpose, because everyone comes to watch him.',
				body: 'LUCKY PETE: let him have Tuesdays.\n\nHe thinks it is the shirt. Do not tell him it is not the shirt. Wardrobe: we need a second shirt, same one, he is wearing it out.\n\nTakings on Tuesdays without Pete: down 31%. Pete is not lucky. Pete is staff. Nobody has told Pete.'
			}
		]
	},
	{
		id: 'museum',
		name: 'Museum of the City',
		tier: 3,
		about: 'Nine thousand objects, and laser beams for eleven of them.',
		rooms: ['Case 19', 'The laser room'],
		files: [
			{
				name: 'authenticity.enc',
				title: 'What is real',
				secret: 'The most famous painting in the city is a copy by the cleaner, and the cleaner\'s is better.',
				body: 'The original was damaged in 1996 (soup).\n\nMrs Petrov from cleaning said she could "have a go". Visitor numbers went up 40%. A professor wept in front of it.\n\nThe original is in the staff toilet. The staff have asked us to hang something nicer.'
			},
			{
				name: 'night_inventory.log',
				title: 'The night count',
				secret: 'There is one more statue at night than there is by day.',
				body: 'DAY COUNT    statues: 212\nNIGHT COUNT  statues: 213\nDAY COUNT    statues: 212\nNIGHT COUNT  statues: 213. it is the one by the window. nice posture\n\nMemo: stop counting at night.'
			}
		]
	},
	{
		id: 'cityhall',
		name: 'City Hall, third floor',
		tier: 3,
		about: 'Where permits go to be considered.',
		rooms: ['The stamp', 'Queue machine'],
		files: [
			{
				name: 'mayor_schedule.enc',
				title: 'The mayor\'s real schedule',
				secret: 'The mayor has a body double, who does all the work and is more popular.',
				body: '09:00  Budget (Other Mayor)\n11:00  Ribbon, bakery (Mayor. there is cake)\n13:00  Crisis (Other Mayor)\n15:00  Nap (both)\n17:00  Debate prep. Polls say people prefer him "on the serious days". Do not show this to the Mayor.'
			},
			{
				name: 'ticket_0001.txt',
				title: 'Ticket number one',
				secret: 'Someone has been waiting in line since 1988, and they have named a chair after him.',
				body: 'NOW SERVING: 88,104\nSTILL WAITING: 0001\n\nHe went to the toilet when he was called. By the time he was back it was 0002. He says he does not mind. He has brought up two children here. One of them works at window 6. She cannot serve him, it would be a conflict of interest.'
			}
		]
	},
	{
		id: 'airline',
		name: 'Meridian Air',
		tier: 3,
		about: 'They will get you there. Your suitcase has its own plans.',
		rooms: ['Belt 7', 'Seat 34B'],
		files: [
			{
				name: 'lost_luggage_strategy.enc',
				title: 'The luggage strategy',
				secret: 'The airline sends lost suitcases on holidays, and takes photos of them.',
				body: 'We used to find them. It was expensive. Now we send a postcard.\n\n"Dear owner, Lisbon is lovely. Do not wait up. Your suitcase."\n\nComplaints down 80%. Three owners have asked if they could join their suitcase. One suitcase has asked for an extension.'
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
