/**
 * What there is to find in a hack: the private files a person may have, the
 * bulk data on their machines, the papers of a business, and the small things
 * that happen while you're in there. Authored data that `startHack` deals out,
 * so no two hacks turn up the same; ids are stored (what you took).
 *
 * A person's private file and a business's paper are written by the Content
 * LLM from `ask`; `disclosure` says who in that document would credibly know
 * what, so an official never becomes a confessor. `spare` is what stands in
 * when it can't (`{char}` is the owner, `{place}` the business).
 */
import type { NodeKind } from './hacking';

export interface Spare {
	secret: string;
	body: string;
}

export interface PersonalFile {
	/** What it can be called on the machine. */
	names: readonly string[];
	/** What it's called in the Vault. */
	label: string;
	/** The machines it's found on. */
	on: readonly NodeKind[];
	/** What the writer (content_hack_file.txt) is asked for. */
	ask: string;
	/** What this kind of document can credibly make its recipient and the reader know. */
	disclosure?: string;
	spare: readonly Spare[];
}

export const PERSONAL_FILES = {
	messages: {
		names: ['messages.log', 'chat_backup.txt', 'thread_0117.log'],
		label: 'Private messages',
		on: ['phone', 'tablet', 'oldphone'],
		ask: 'an excerpt of a private chat between {{char}} and someone they trust, as a log of 8 to 14 short lines like "[23:41] name: text"',
		disclosure: 'The other person already knows the shared history: never recite it to explain it to the hacker. They may be a confidant, an accomplice or someone {{char}} still lies to. Use their real shorthand and trust; the hacker infers what they do not spell out.',
		spare: [
			{
				secret: '{char} has been offered a job in another city, and has not told anyone.',
				body: '[23:12] {char}: they said yes\n[23:12] {char}: they want me there in the spring\n[23:14] Sam: WHAT. does anyone know\n[23:15] {char}: you\n[23:15] {char}: just you\n[23:19] Sam: are you going to take it\n[23:31] {char}: I keep walking round the flat touching things'
			},
			{
				secret: '{char} never sent the money back, and has let someone else take the blame for it.',
				body: '[00:41] {char}: are you awake\n[00:44] Jo: now I am\n[00:45] {char}: you know the money that went missing\n[00:45] Jo: the thing they sacked Ben for?\n[00:52] {char}: yeah\n[00:58] Jo: no. tell me no\n[01:03] {char}: I was going to put it back'
			}
		]
	},
	notes: {
		names: ['notes_private.txt', 'untitled.txt', 'dont_read.txt'],
		label: 'Private notes',
		on: ['phone', 'laptop', 'tablet'],
		ask: 'a private note {{char}} wrote to themselves and never meant anyone to read: a draft of a message never sent, or a late night ramble, 60 to 130 words',
		spare: [
			{
				secret: '{char} has written the same apology forty times and never sent it.',
				body: 'Draft 41.\n\nI know it has been six years. I know you moved. I am not writing so you will write back.\n\nI should have come to the hospital. I sat in the car park. I had flowers. I gave them to a man who was crying by the ticket machine and I drove home and told everyone the traffic was bad.\n\nDo not send this one either.'
			},
			{
				secret: '{char} keeps a list of everyone who has been kind to them, in case it runs out.',
				body: 'PEOPLE WHO WERE NICE THIS MONTH\n- woman on the bus (scarf)\n- the man at the till, he said "see you tomorrow" like he meant it\n- nobody Tuesday\n- nobody Wednesday\n- the neighbour held the door. counts\n\nLast month was longer.'
			}
		]
	},
	searches: {
		names: ['history.db', 'recent_searches.txt', 'browser_0200.db'],
		label: 'Search history',
		on: ['phone', 'laptop', 'tablet'],
		ask: 'the search history of one night on {{char}}\'s phone, 9 to 14 lines like "[02:14] what they typed", that tells a story from top to bottom',
		spare: [
			{
				secret: '{char} secretly plans to disappear for a while.',
				body: '[01:12] cheap flights one way\n[01:13] cheap flights one way tomorrow\n[01:20] do you need to tell work\n[01:26] how long until someone reports you missing\n[01:31] can cats be left with neighbours\n[01:32] neighbour allergic to cats what now\n[01:48] cat passport\n[02:10] flights for two one is a cat'
			},
			{
				secret: '{char} once won an award for something someone else made.',
				body: '[03:02] can you give an award back\n[03:03] can you give an award back anonymously\n[03:09] how do people find out who really made something\n[03:15] is it a crime if they never asked\n[03:16] is it a crime if they did ask\n[03:40] what to say when someone asks how you made it'
			}
		]
	},
	voicememo: {
		names: ['memo_014.m4a', 'new_recording_31.m4a', 'car_park.m4a'],
		label: 'Voice memo',
		on: ['phone', 'watch', 'car', 'oldphone'],
		ask: 'the transcript of a voice memo {{char}} recorded alone and never sent to anyone, 70 to 130 words, spoken and rambling, with sounds in brackets like [car door] or [long pause]',
		spare: [
			{
				secret: '{char} got the sack three weeks ago and still leaves the house every morning as if going to work.',
				body: '[engine off]\nOkay. Day fifteen. I am in the car park at the garden centre again.\n[wrapper]\nThe woman in the cafe asked if I work nearby. I said yes. I said I was in logistics. I do not know why I said logistics.\n[long pause]\nSo I leave at five, I get home at half past, I say it was busy. I should say something this weekend. I said that last weekend.\n[rain]\nThey have a sale on ferns.'
			}
		]
	},
	drafts: {
		names: ['drafts.mbox', 'unsent.eml', 'outbox_stuck.eml'],
		label: 'Unsent emails',
		on: ['laptop', 'cloud', 'work'],
		ask: 'three unsent email drafts from {{char}} to the same person, each with a date and a subject line, each one shorter and more honest than the last, 80 to 140 words in all',
		disclosure: 'These are never sent. The intended recipient may already know much of it, so do not fill in their past on their behalf. {{char}} can be increasingly honest as they revise, but every draft remains something they might actually send to that particular person.',
		spare: [
			{
				secret: '{char} wants out of the business they run with their best friend.',
				body: 'DRAFT, 3 March\nSubject: Q2 planning\nHi Robin, lots of good ideas in your last mail! Before we order the second van I just wanted to flag one or two small things.\n\nDRAFT, 9 March\nSubject: the van\nRobin, I do not think we should buy the van. I do not think I should be there when you buy the van.\n\nDRAFT, 21 March\nSubject: (none)\nI want to stop. I have wanted to stop since the first van.'
			}
		]
	},
	alarms: {
		names: ['alarms.plist', 'clock_settings.json'],
		label: 'Alarms',
		on: ['phone', 'watch'],
		ask: 'the list of alarms on {{char}}\'s phone, 8 to 12 lines like "06:10  label they gave it  (on)", where the labels are little messages to themselves that together give something away',
		spare: [
			{
				secret: '{char} has a second family dinner every Sunday that nobody at home knows about.',
				body: '06:30  up  (on)\n06:40  UP  (on)\n12:00  text Mum back, properly  (on)\n16:45  Sunday: say you are going to the gym  (on)\n16:50  Sunday: take the gym bag  (on)\n17:15  Sunday: Dad and the new kids. be nice to her  (on)\n19:30  Sunday: wet your hair before you go in  (on)\n19:31  Sunday: eat dinner again  (on)'
			}
		]
	},
	orders: {
		names: ['orders.csv', 'my_purchases.pdf', 'basket_saved.csv'],
		label: 'Order history',
		on: ['laptop', 'phone', 'tablet', 'home'],
		ask: '{{char}}\'s online orders over a few weeks, 8 to 12 lines like "3 May  what it was  (returned / kept / gift note: ...)", that add up to something they are hiding',
		disclosure: 'Only purchases, returns, delivery details and a gift message {{char}} actually supplied. The merchant does not know their personal history and there are no authorial explanations of why they bought things.',
		spare: [
			{
				secret: '{char} sends themselves flowers at work, so that people think there is somebody.',
				body: '2 Feb   roses, 12, deliver to: work. gift note: "thinking of you x"\n2 Feb   gift wrap for the above\n14 Feb  roses, 24, deliver to: work. gift note: "still thinking of you. M."\n15 Feb  book: Lying, A Beginner\'s Guide  (returned)\n1 Mar   framed photo, man with dog, stock image  (kept)\n9 Mar   roses, 12, deliver to: work. gift note: "sorry about the fight. M."\n30 Mar  black dress  (kept)\n30 Mar  sympathy card, blank, x10, deliver to: work'
			}
		]
	},
	calendar: {
		names: ['calendar.ics', 'week_19.ics'],
		label: 'Private calendar',
		on: ['phone', 'laptop', 'work', 'cloud'],
		ask: 'one week of {{char}}\'s private calendar, 9 to 14 entries like "Tue 18:30  what  (note to self)", with one thing in it that they keep from everyone',
		spare: [
			{
				secret: '{char} is learning to read, and has hidden for years that they hardly can.',
				body: 'Mon 09:00  work. ask Pete to "check" the form (he reads it out)\nMon 19:00  library, room 2. go in the side door\nTue 12:30  lunch with the team. NEW PLACE, look the menu up tonight, have soup\nWed 19:00  library, room 2. page 14\nThu 08:00  forgot my glasses (say it before they hand me anything)\nFri 19:00  library, room 2. she says I can pick a real book\nSat        read to Ella. the duck one. I know the duck one'
			}
		]
	},
	spending: {
		names: ['budget_REAL.xlsx', 'statement_04.pdf', 'where_it_goes.xlsx'],
		label: 'Secret budget',
		on: ['laptop', 'cloud', 'bank'],
		ask: '{{char}}\'s own private budget for a month, 8 to 12 lines like "what ..... $amount  (honest comment)", with one line that they would never explain to anyone',
		spare: [
			{
				secret: '{char} still pays the rent on the flat they shared with someone who left them.',
				body: 'rent .................. $900\nrent (other) .......... $740  (do not add these up)\nfood .................. $210\ncoffee ................ $96  (fine)\ngas, other flat ....... $18  (in case it gets cold in there)\nplants, other flat .... $12\nlocksmith ............. $0  (did not call them again)\nsaved ................. $0\n\nNOTE: lease is up in June. decide by June. (this note is from last June)'
			}
		]
	},
	diary: {
		names: ['diary.docx', 'journal_locked.txt', 'day_by_day.txt'],
		label: 'Diary',
		on: ['laptop', 'tablet', 'cloud'],
		ask: 'four short diary entries by {{char}} from the same fortnight, each with a day, 90 to 150 words in all, about something that is going on right now',
		spare: [
			{
				secret: '{char} has been sabotaging the office plant competition, and has started to feel bad about it.',
				body: 'Mon. Janet\'s fern is winning. Put salt in it. Just a bit.\n\nThu. The fern looks awful. Janet brought it a little lamp from home. She has named it.\n\nTue. Janet cried in the kitchen. I said ferns are difficult. I said it might be the air. She thanked me. She said I am the only one who asks.\n\nFri. Bought an identical fern. Swapped it at 7 this morning. She says it is a miracle. She has told everyone. The old one is in my bath. I think it is coming back.'
			}
		]
	},
	reviews: {
		names: ['my_reviews.html', 'posted_as_guest.html'],
		label: 'Anonymous reviews',
		on: ['phone', 'laptop', 'tablet'],
		ask: 'five online reviews {{char}} posted under a made-up name, each with stars and one to three sentences, for very different places and things, which together give away something about their life',
		spare: [
			{
				secret: '{char} still goes to the restaurant where their marriage ended, every month, alone.',
				body: 'as "Gordon T."\n\nSTAPLER, HEAVY DUTY  5/5\nStaples.\n\nTHE LANTERN ROOM  2/5\nTable by the window is too near the door. You can see people leave.\n\nTHE LANTERN ROOM  2/5\nWent again. Same table. Waiter remembered me, which is a bit much.\n\nSINGLE DUVET  4/5\nSmaller than you would think.\n\nTHE LANTERN ROOM  3/5\nThey have started bringing one menu without asking. Soup good.'
			}
		]
	},
	forum: {
		names: ['forum_cache.html', 'throwaway_account.html'],
		label: 'Anonymous post',
		on: ['laptop', 'phone', 'tablet'],
		ask: 'a post {{char}} made on an advice forum under a throwaway name, 60 to 110 words, asking strangers about something in their real life, followed by three short replies from strangers and one last answer from {{char}}',
		disclosure: '{{char}} wants practical advice without exposing their identity. Give only the facts a stranger needs to answer; remove or blur identifying details. Shame and embarrassment can be admitted behind the throwaway, but not their name, workplace, crimes or private history merely for drama.',
		spare: [
			{
				secret: '{char} told everyone they ran the marathon, and actually took the bus.',
				body: 'throwaway_4471: I told people I was doing a marathon for charity. I trained twice. On the day I got on at mile 3 and off at mile 24. They gave me a medal. My grandad has asked to be buried with it. He is not even ill, he is just planning ahead. What do I do\n\nruns_with_knives: run one for real then swap the medals\nbev_from_leeds: which bus\ncalm_down_dave: how much did you raise\n\nthrowaway_4471: $6,200. it was the 38'
			}
		]
	},
	groupchat: {
		names: ['group_export.txt', 'the_girls_and_dave.txt', 'left_the_group.log'],
		label: 'Group chat',
		on: ['phone', 'oldphone', 'tablet'],
		ask: 'an excerpt of a group chat with {{char}} and three others, 10 to 15 short lines like "name: text", in which {{char}} lies about something, and one private side message to one of them that shows the truth',
		disclosure: 'Each person hears only what {{char}} would deliberately tell them. The group gets the public lie or the casual version. One trusted recipient may learn more in the side message, never an unsolicited explanation of {{char}}\'s whole history. Nobody other than {{char}} has to understand the full secret.',
		spare: [
			{
				secret: '{char} is the one who has been letting down the tyres in their own street.',
				body: 'STREET WATCH (4)\nPam: ANOTHER one last night. the blue van\n{char}: awful. who does that\nIrfan: I say we get a camera\nLou: I have a camera\n{char}: cameras are expensive though\nLou: I HAVE one\n{char}: is it on\nLou: it will be tonight\n{char}: great. good. finally\n\n(to Irfan)\n{char}: which way does Lou\'s window face\n{char}: asking because I want to feel safe'
			}
		]
	},
	ranking: {
		names: ['ranking_v12.xlsx', 'people.xlsx', 'scores_FINAL.xlsx'],
		label: 'The ranking',
		on: ['laptop', 'cloud', 'work'],
		ask: 'a private spreadsheet in which {{char}} rates people in their life or something oddly specific, 8 to 11 rows like "name | score out of 10 | reason", where one row says far more than they meant',
		spare: [
			{
				secret: '{char} is in love with their sister\'s husband-to-be, and is meant to give a speech at the wedding.',
				body: 'WEDDING GUESTS | risk /10 | why\nUncle Ray | 7 | the microphone\nAunt Bea | 4 | will ask when it is my turn\nDJ | 6 | is Uncle Ray\'s friend\nMum | 3 | cries early, done by 3pm\nThe dog | 2 | has rings\nMe, speech | 9 | cannot look at him for longer than 2 seconds. practised with a lamp\nMe, dancing | 10 | he said "save me one"\nMe, after | ? | '
			}
		]
	},
	support: {
		names: ['support_ticket.txt', 'live_chat_88213.txt'],
		label: 'Customer support chat',
		on: ['laptop', 'phone', 'home'],
		ask: 'a chat between {{char}} and a customer support agent about something ordinary, 8 to 12 short lines',
		disclosure: 'The agent is a stranger doing their job. {{char}} gives the minimum instruction needed, with any account details that instruction genuinely requires. They would reasonably hide their crimes, motives, relationships and private history. No unsolicited background or confession: the request or a guarded detail suggests a secret the agent never learns.',
		spare: [
			{
				secret: '{char} keeps paying a dead friend\'s phone contract to be able to hear the voicemail greeting.',
				body: 'AGENT: Hi, I see you want to change your plan?\n{char}: no. I want to keep the other one. the second number\nAGENT: That line has not been used in 14 months.\n{char}: I ring it\nAGENT: You could save $22 a month by cancelling.\n{char}: what happens to the voicemail\nAGENT: The mailbox would be deleted.\n{char}: the greeting too?\nAGENT: Yes.\n{char}: then no\nAGENT: Is that a business message?\n{char}: it is just him saying he will call back'
			}
		]
	},
	speaker: {
		names: ['voice_commands.log', 'speaker_history.log'],
		label: 'What they told the speaker',
		on: ['home'],
		ask: 'a log of voice commands {{char}} gave the smart speaker at home over one evening, 8 to 12 lines like "[21:07] their request -> what it answered". Only things addressed to the device, not a transcript of their conversation',
		disclosure: 'The device is treated as an appliance, not a confidant. People ask for music, information, a timer or repeat a phrase they are practising. Private meaning comes from the requests; the assistant never draws out a confession or gives advice about their secret.',
		spare: [
			{
				secret: '{char} practises being fired, in case it happens again.',
				body: '[19:40] play something cheerful  -> Playing: Cheerful Mix\n[19:41] not that cheerful  -> Playing: Rain\n[20:15] say "please take a seat"  -> Please take a seat\n[20:16] say "this is not easy for us"  -> This is not easy for us\n[20:16] I completely understand  -> I am not sure about that\n[20:18] again  -> Please take a seat\n[20:19] I completely understand. no. I said it too fast. again  -> Please take a seat\n[20:31] say "you were great"  -> You were great\n[20:31] thank you'
			}
		]
	},
	heartbeat: {
		names: ['heart_rate.csv', 'health_export.csv'],
		label: 'Heart rate log',
		on: ['watch'],
		ask: 'one day of {{char}}\'s smartwatch log, 9 to 13 lines like "14:32  118 bpm  where they were", in which their heart and activity give away what they hide',
		disclosure: 'The watch records pulse, activity and perhaps its location. It cannot know emotions or what anybody said. Its automated warnings are only about exercise and health. A brief workout label may be typed by {{char}}; no inner monologue in a data field.',
		spare: [
			{
				secret: '{char} is terrified of their own boss, and in love with the man who fixes the lift.',
				body: '08:55   71 bpm  work, lobby\n09:00  122 bpm  work, meeting. watch asks: are you exercising? NO\n09:40  124 bpm  still the meeting. watch congratulates you on your workout\n12:10   70 bpm  lunch\n14:32  118 bpm  lift, standing still. note: he said "going up?"\n14:33  131 bpm  lift. note: I said "always". ALWAYS??\n14:35  129 bpm  toilets, sitting on the floor\n17:20  117 bpm  took the lift down. took it up. took it down'
			}
		]
	},
	trips: {
		names: ['nav_history.gpx', 'trips.kml', 'where_ive_been.gpx'],
		label: 'Where they drive',
		on: ['car', 'phone'],
		ask: 'the trip history from {{char}}\'s car or phone over two weeks, 8 to 12 lines like "Tue 22:40  from -> to  (parked 1 h 10, engine on)", with one place that keeps coming back',
		disclosure: 'A navigation system records times, places and a little device metadata only. It cannot know feelings, conversations, what happened indoors or why {{char}} travelled. Any personal note must be a saved-place label they plausibly typed, never the device narrating their life.',
		spare: [
			{
				secret: '{char} parks outside the house they grew up in several nights a week, watching the family who lives there now.',
				body: 'Mon 18:05  work -> home\nMon 22:30  home -> 14 Alder Lane  (parked 40 min, lights off)\nMon 23:15  14 Alder Lane -> home\nWed 22:25  home -> 14 Alder Lane  (parked 1 h 05)\nThu 12:10  work -> paint shop\nFri 22:30  home -> 14 Alder Lane  (parked 20 min)\nSat 10:00  home -> 14 Alder Lane  (parked 2 min. saved as: "my room is yellow now")\nSun 22:30  home -> 14 Alder Lane  (parked 1 h 50)'
			}
		]
	},
	gamechat: {
		names: ['party_chat.log', 'guild_messages.log'],
		label: 'Late night game chat',
		on: ['console'],
		ask: 'a late night chat between {{char}}, under a gamer name, and an online friend they have never met, 10 to 15 short lines, half about the game and half about real life',
		disclosure: 'The online friend knows only what {{char}} has chosen to share over time. Keep real identifying details guarded and preserve any lies {{char}} uses to protect them. A slip or believable confidence reveals a fragment, not a complete backstory the friend has no reason to hear.',
		spare: [
			{
				secret: '{char} tells their only online friend that they live in a castle, and now the friend wants to visit.',
				body: 'xX_Bjorn_Xx: behind you\n{char}: got him\nxX_Bjorn_Xx: so. I booked it\n{char}: booked what\nxX_Bjorn_Xx: the train!! two weeks. I want to see the tower\n{char}: which tower\nxX_Bjorn_Xx: YOUR tower. with the owl\n{char}: ah\n{char}: the owl died\nxX_Bjorn_Xx: no!!! Gerald??\n{char}: there was a fire\nxX_Bjorn_Xx: in the TOWER?\n{char}: brb'
			}
		]
	},
	deleted: {
		names: ['recently_deleted.zip', 'trash_album.zip'],
		label: 'Deleted photos',
		on: ['phone', 'cloud', 'tablet', 'oldphone'],
		ask: 'an automatic description of the eight or nine photos in {{char}}\'s "recently deleted" folder, one line each like "IMG_2207  what is in it  (deleted 02:14, restored 02:15, deleted 02:16)", that tell what happened. Nothing nude or sexual',
		spare: [
			{
				secret: '{char} took back the engagement ring they were going to propose with, and nobody knows there ever was one.',
				body: 'IMG_2201  a small box on a kitchen table\nIMG_2202  the same box, open, a ring\nIMG_2203  a restaurant table for two, candle\nIMG_2204  the same table, one coat gone from the chair\nIMG_2205  blurry, pavement\nIMG_2206  a shop receipt: REFUND\nIMG_2207  a hand with nothing on it  (deleted 02:14, restored 02:15, deleted 02:16)\nIMG_2208  a new television'
			}
		]
	},
	fiction: {
		names: ['novel_ch1.docx', 'lyrics.txt', 'story_not_about_me.docx'],
		label: 'Something they wrote',
		on: ['laptop', 'tablet', 'cloud'],
		ask: 'the opening of a clumsy story or a song {{char}} is secretly writing, 80 to 140 words, that is very obviously about their own life with the names changed, plus one comment they left themselves in the margin',
		spare: [
			{
				secret: '{char} let their brother take the blame for a car crash years ago, and is trying to write it down.',
				body: 'CHAPTER ONE\n\nIt was raining when Not-Me got into the car, and Not-Me had not been drinking, or only a little. Not-Me\'s brother, who we shall call Kevin, was asleep in the back.\n\nWhen the police came, Kevin was in the front.\n\nNobody ever asked Not-Me how Kevin got to the front. It is the sort of thing you would think somebody would ask.\n\n[comment] his name IS Kevin. change it\n[comment] change all of it'
			}
		]
	},
	letter: {
		names: ['open_later.pdf', 'to_be_read_after.docx', 'for_when_im_gone.docx'],
		label: 'A letter for later',
		on: ['laptop', 'cloud'],
		ask: 'a letter {{char}} wrote to be opened much later, by themselves or by someone close, 80 to 140 words, that admits one thing plainly. Not a suicide note: they are fine, they just wanted it written down',
		spare: [
			{
				secret: '{char} never liked the family recipe everyone thinks they invented: it came off the back of a packet.',
				body: 'To whoever sorts out my things.\n\nThe stew is not mine. I know there is a plaque.\n\nIt was on the back of a packet of barley in 1998. I changed the barley. Your aunt asked what was in it and I said "love" because I had thrown the packet away, and it got out of hand.\n\nPlease take the plaque down before somebody from the barley company sees it.\n\nIt is a good stew. It says so on the packet.'
			}
		]
	},
	application: {
		names: ['cv_honest.docx', 'application_v9.docx'],
		label: 'The honest CV',
		on: ['laptop', 'work'],
		ask: '{{char}}\'s CV or job application with the comments they left in it for themselves, 9 to 13 lines, where the comments give away what is not true or what they are running from',
		spare: [
			{
				secret: '{char} does not have the degree their whole job depends on.',
				body: 'EDUCATION\nBSc, second class  [comment: say "second class", people do not check second class]\nThesis: "Load and Structure"  [comment: that is a library book. I still have it]\n\nEXPERIENCE\nSix years, senior  [comment: this part is true. I am good at it. that is the worst bit]\n\nREFERENCES\nProf. A. Lindgren  [comment: my flatmate. does a voice]\n\nHOBBIES\nWalking  [comment: never put "honesty" again. she asked for an example]'
			}
		]
	},
	todo: {
		names: ['todo.txt', 'list_REAL.txt'],
		label: 'To-do list',
		on: ['phone', 'laptop', 'watch', 'tablet', 'home'],
		ask: '{{char}}\'s to-do list, 9 to 13 short items, some ticked, some crossed out and rewritten, in which ordinary chores sit next to one thing they keep putting off',
		spare: [
			{
				secret: '{char} hit the neighbour\'s cat with the car, hid it, and is now helping to look for it.',
				body: '[x] milk\n[x] car wash. FRONT of car\n[x] help Mrs Dorsey put up the posters\n[ ] tell Mrs Dorsey\n[x] buy the same bush, plant it on top\n[x] help Mrs Dorsey look behind the garages\n[ ] tell Mrs Dorsey (weekend)\n[x] eat the cake Mrs Dorsey baked me for helping\n[ ] look up: do cats come back\n[ ] look up: ginger cats for sale, white foot'
			}
		]
	},
	profile: {
		names: ['bio_drafts.txt', 'about_me_v6.txt'],
		label: 'Dating profile drafts',
		on: ['phone', 'tablet'],
		ask: 'five drafts of the same short dating profile by {{char}}, numbered, each crossed out for a more honest one, 80 to 130 words in all. Nothing sexual',
		spare: [
			{
				secret: '{char} has never been on a date, and has made up an ex to seem normal.',
				body: '1. Easy-going, love travel, looking for my partner in crime!\n2. Easy-going. Have been to one (1) airport.\n3. Recently out of something long, so taking it slow. Her name was Claire.\n4. Claire was tall. Claire did not like my cooking. If we match please do not ask what Claire did for a living, I have told two people two things.\n5. Hi. There is no Claire. I am 90 percent sure I would be good at this.'
			}
		]
	},
	doorbell: {
		names: ['front_door.log', 'motion_events.log'],
		label: 'Doorbell camera log',
		on: ['cameras'],
		ask: 'the log of the camera at {{char}}\'s front door over a few days, 9 to 13 lines like "Thu 23:52  what it saw", about {{char}} and who comes and goes, that shows what they do when they think nobody sees',
		disclosure: 'The camera records visible movement at the door, never speech indoors, intentions or what happens elsewhere. People may handle an object or stay briefly outside, but the log does not speak for them or interpret their lives.',
		spare: [
			{
				secret: '{char} steals the neighbours\' parcels, and brings them back a day later, better wrapped.',
				body: 'Mon 14:10  courier, parcel for no. 6\nMon 14:12  {char} takes parcel for no. 6\nTue 05:55  {char} returns parcel for no. 6. it has a ribbon now\nTue 13:40  courier, parcel for no. 8\nTue 13:41  {char} takes parcel for no. 8\nWed 06:02  {char} returns parcel for no. 8. new tape, neat corners\nWed 06:03  {char} stands back, looks at it, adjusts the bow\nThu 18:30  no. 6 and no. 8 on the steps, comparing bows. pointing at the camera'
			}
		]
	},
	complaint: {
		names: ['HR_thread.pdf', 'fwd_fwd_re_incident.eml'],
		label: 'Trouble at work',
		on: ['work', 'mail'],
		ask: 'an email thread between {{char}} and somebody at work (HR, a boss or a colleague) about an incident, 4 to 6 short mails with sender and time, which gets more awkward with every mail',
		disclosure: 'The coworker gets only the account {{char}} wants officially recorded: a denial, an excuse or the minimum answer they must give. {{char}} conceals their motives and any wrongdoing rather than confessing. Contradictions or a detail they were forced to supply let the reader infer the rest.',
		spare: [
			{
				secret: '{char} has been doing a colleague\'s job for a year, because that colleague does not exist.',
				body: 'HR, 09:02: Could you ask Martin to come to the summer party this year? Nobody in HR has met him.\n{char}, 09:40: Martin is shy.\nHR, 09:44: He has the best numbers on the floor. We would like to give him an award.\n{char}, 10:30: He would hate that.\nHR, 10:31: He has not taken a day off.\n{char}, 11:15: Neither have I.\nHR, 11:16: Could you both come up at two?'
			}
		]
	}
} as const satisfies Record<string, PersonalFile>;
export type PersonalFileId = keyof typeof PERSONAL_FILES | 'about_you' | 'photo';

/** A file about you: only your contacts have one. Its name is yours. */
export const ABOUT_YOU: PersonalFile = {
	names: [],
	label: 'A file about you',
	on: ['phone', 'laptop', 'tablet', 'cloud'],
	ask: 'a private file {{char}} keeps about {{user}}: a few notes, 60 to 130 words, on what they really think of {{user}} and would never say to their face. The secret is that opinion, and it is no stronger than how well they know each other',
	spare: [
		{
			secret: '{char} writes down what you say, because they are never sure you mean it.',
			body: 'Things to remember:\n- takes a second too long before saying "I\'m fine"\n- always asks how I am. actually waits for the answer. suspicious\n- do not mention the birthday\n- laughed at my joke on Tuesday. it was not a good joke\n\nEither the nicest person I know or they want something. Give it another month.'
		}
	]
};

/**
 * A photo they're in, with its picture (the Stolen Photos setting): only who
 * has Image Tags. The writer does the text saved with it, and the picture is
 * made from that (`image_hack_photo.txt`).
 */
export const PHOTO: PersonalFile = {
	names: ['IMG_4471.jpg', 'IMG_0093.jpg', 'dont_post.jpg', 'photo_hidden.png'],
	label: 'A private photo',
	on: ['phone', 'tablet', 'cloud', 'oldphone', 'laptop'],
	ask: 'what is saved with one photo of {{char}}, alone in the picture, that they have shown nobody. First one line with a made-up camera file name, the day and time it was taken, and the place. Then "In the picture:" and one or two plain sentences on what {{char}} is doing, where, what they have on and the one thing in it that gives the secret away. Then "Note to self:" and what {{char}} wrote under it, 25 to 60 words. Only things that can be seen go in the picture. Nothing nude or sexual in it',
	spare: [
		{
			secret: '{char} still has the coat of someone who left them, and wears it at home.',
			body: 'IMG_4471  Sun 23:48  home, hallway\n\nIn the picture: {char} in front of the hallway mirror, in a dark green coat several sizes too big, holding the collar up to their face.\n\nNote to self: It stopped smelling of anything in March. I said I had posted it back. I keep saying the post is slow.'
		},
		{
			secret: '{char} has been sleeping in the car for a week and has told nobody.',
			body: 'IMG_0093  Thu 06:12  car park, level 3\n\nIn the picture: {char} on the back seat of a car in a grey hoodie, under a blanket, with a toothbrush in a paper cup on the armrest.\n\nNote to self: Day seven. Taking one each morning so I can laugh about it later. Showers at the gym from six. If anyone asks, I am an early riser now.'
		}
	]
};

export const personalFile = (id: string): PersonalFile => (id === 'about_you' ? ABOUT_YOU : id === 'photo' ? PHOTO : (PERSONAL_FILES as Record<string, PersonalFile>)[id] ?? PERSONAL_FILES.notes);

// ── What the secret is like ──

export interface SecretKind {
	/** How often it comes up, next to the others. */
	weight: number;
	/** How it should land. */
	like: string;
	/** What it's about: a private file's writer picks from a few of these, a paper gets one. */
	about: readonly string[];
}

/**
 * What sort of secret a private file holds, dealt per file: left to itself the
 * writer always picks the same sort. About half are small and human, so that
 * the dark ones still come as a shock. A subject must never ask for the opposite
 * of who somebody is (a secret front, a hidden other side): the writer takes it
 * literally, and the file stops being about them.
 */
export const SECRET_KINDS: readonly SecretKind[] = [
	{
		weight: 3,
		like: 'SMALL AND FUNNY. Petty, silly or odd, and taken far too seriously by {{char}}. The reader should smile, and like them a bit more, or a bit less.',
		about: [
			'a petty feud or revenge they are quietly carrying on',
			'a small lie that got out of hand and now has to be kept up',
			'a small thing they once said they could do, and now have to keep faking',
			'a silly habit or ritual they would deny',
			'a competition nobody else knows they are in',
			'something of somebody else\'s that they broke, lost or ate, and how they covered it up',
			'a guilty pleasure, and the trouble they go to for it',
			'an absurd plan they are serious about'
		]
	},
	{
		weight: 2,
		like: 'TENDER. Something soft or a little sad that {{char}} keeps hidden because it would show too much. The reader should feel for them. Not tragic.',
		about: [
			'something kind they do for somebody who doesn\'t know it is them',
			'somebody they miss, and what they still do because of it',
			'a dream they are working on and too shy to mention',
			'somebody they like, and what they can\'t get themselves to say',
			'something they are afraid of or can\'t do, and how they get around it',
			'a big decision they have made or are putting off, and have told nobody about'
		]
	},
	{
		weight: 2,
		like: 'EMBARRASSING. The reader should cringe and want to look away. It is humiliating, not cute: if this got out, {{char}} could not face the people they know. Go all the way: the worst detail is in the file, concrete and exact. Don\'t soften it, excuse it, or turn it into a quirk or a joke.',
		about: [
			'something they did to impress somebody, that went badly wrong and that they are still covering up',
			'a crush or fixation on somebody who would be appalled to know, and the pathetic thing they did about it',
			'a problem with their body or their hygiene that they go to absurd lengths to hide',
			'begging: how low they went to get somebody or something back, and the answer they got',
			'something about their life that they exaggerate to everyone, and what it is really like',
			'something they do when they are alone that nobody could explain if they were walked in on',
			'the time they lost control of themselves in front of others, and what they claimed had happened',
			'what they secretly pay for, and how much, to feel wanted or important',
			'being caught doing something shameful, and what they did to keep the one who saw it quiet'
		]
	},
	{
		weight: 2,
		like: 'DISTURBING. The reader should feel a chill, and be uneasy the next time they meet {{char}}. What makes it worse is how normal {{char}} finds it: they are calm, practical, or sure they are in the right. Go all the way: the worst detail is in the file, concrete and exact. Don\'t soften it, excuse it, or turn it into a quirk or a joke.',
		about: [
			'they watch or follow somebody who has no idea, and how far it has gone',
			'something they took from somebody and keep, and what they do with it',
			'something cruel they did on purpose to somebody who trusted them, and that they do not regret',
			'somebody got badly hurt or died, and what {{char}} did, or stood there and did not do',
			'they are slowly ruining the life of somebody close to them, who comes to them for comfort',
			'a thing they have been preparing for a long time, step by step, that somebody should be warned about',
			'what they felt when something terrible happened to somebody else, and what they did to feel it again',
			'something in their home that no visitor may find, and the rules they have for it'
		]
	},
	{
		weight: 1,
		like: 'PAINFUL. The reader should wish they had not opened it. Raw and plain, with nothing sweet about it. Go all the way: the worst detail is in the file, concrete and exact. Don\'t soften it, excuse it, or turn it into a quirk or a joke.',
		about: [
			'what they really think of somebody who loves them',
			'the worst thing they ever did to somebody, that the other still blames on themselves',
			'something they gave up or walked out on, and the lie they tell about it'
		]
	}
];

/** What a file about you is like, by whether they hardly know you yet or do. */
export const ABOUT_YOU_KINDS: Record<'barely' | 'known', readonly SecretKind[]> = {
	barely: [
		{
			weight: 1,
			like: 'LIGHT. The passing thoughts of somebody who has met {{user}} a few times at most, and has a life of their own. Dry, honest, a little unfair.',
			about: [
				'a first impression of {{user}}, and the one thing that doesn\'t add up about them',
				'something {{user}} did or said that annoyed them, and that they were too polite to mention',
				'whether {{user}} is worth the bother of getting to know, for and against',
				'something they told {{user}} about themselves that isn\'t true, and now have to remember',
				'something they could use {{user}} for'
			]
		}
	],
	known: [
		{
			weight: 1,
			like: 'HONEST. What somebody writes about a person they know well when they are sure that person will never read it. Mixed feelings, exact observations.',
			about: [
				'something about {{user}} that has been bothering them for a while',
				'something they noticed about {{user}} and have decided not to bring up',
				'what {{user}} means to them, which they would be embarrassed to say',
				'something they did behind {{user}}\'s back',
				'something they envy {{user}} for',
				'a suspicion about {{user}} that they are collecting evidence for'
			]
		}
	]
};

// ── Bulk data ──

/** A pile of data, worth something only to a broker. `{a-b}` in a line becomes a number in between. */
export interface Bulk {
	name: string;
	title: string;
	on: readonly NodeKind[];
	lines: readonly string[];
}

export const PERSON_BULK: Record<string, Bulk> = {
	photos: { name: 'camera_roll.zip', title: 'The camera roll', on: ['phone', 'cloud', 'oldphone', 'nas'], lines: ['{2000-19000} photos', '{100-900} of the same sunset', '{40-300} of a dog that is not theirs', '{3-30} accidental ones of a pocket'] },
	contacts: { name: 'contacts.vcf', title: 'The address book', on: ['phone', 'oldphone'], lines: ['{80-600} contacts', '{4-19} called "do not answer"', '1 called "do not answer (answer)"', '{2-9} plumbers'] },
	passwords: { name: 'passwords.kdbx', title: 'Saved passwords', on: ['laptop', 'cloud', 'work'], lines: ['{30-140} saved passwords', '{28-29} of them the same one', '1 security question: "name of first pet"', '1 answer: "none of your business"'] },
	places: { name: 'location_history.db', title: 'Two years of places', on: ['phone', 'watch', 'car', 'cloud'], lines: ['{4000-48000} points on a map', '{200-900} visits to the same bakery', '{2-9} trips that turned round halfway', '1 night in a field'] },
	voicemail: { name: 'voicemail_all.zip', title: 'Every voicemail', on: ['phone', 'oldphone'], lines: ['{40-300} voicemails, unheard', '{30-39} from their mother', '{2-9} of somebody breathing', '1 of a whole wedding, from inside a handbag'] },
	house: { name: 'smart_home.db', title: 'The house, minute by minute', on: ['home', 'cameras', 'nas'], lines: ['{9000-90000} times a light went on', '{300-900} visits to the fridge after midnight', '{100-290} of them without taking anything', 'Heating: an argument between two people'] },
	saves: { name: 'savegames.zip', title: 'Saved games', on: ['console', 'nas'], lines: ['{1200-6000} hours played', '1 farm, very well kept', '{11-60} villages burned in the other game', 'Last online: always'] },
	playlists: { name: 'listening_history.json', title: 'Everything they listen to', on: ['phone', 'car', 'home', 'cloud'], lines: ['{9000-60000} songs', '{200-900} times the same one, in one week in March', '{10-90} hours of whale noises', '1 playlist called "crying (gym)"'] },
	backup: { name: 'backup_OLD_final.bak', title: 'An old backup', on: ['cloud', 'nas', 'laptop', 'oldphone'], lines: ['{30-200} GB of everything', '{20-190} copies of the same CV', '{3-40} folders called "New folder"', '1 folder called "sort this out", from nine years ago'] },
	fitness: { name: 'fitness_sync.db', title: 'Fitness data', on: ['watch'], lines: ['{900000-9000000} steps', '{2-20} runs', '{400-900} nights of sleep, mostly theory', '{12-90} workouts that were stairs'] }
};

export const MARK_BULK: Record<string, Bulk> = {
	customers: { name: 'customers.db', title: 'The customer list', on: ['server', 'laptop'], lines: ['{2000-48000} customer records', '{300-6000} email addresses that bounce', '{20-400} complaints, unread', '1 customer marked "be careful"'] },
	payroll: { name: 'payroll.csv', title: 'Who earns what', on: ['server', 'mail', 'laptop'], lines: ['{20-900} salaries', '{2-9} people who left years ago, still paid', '1 raise, given by somebody to themselves', '{3-30} bonuses called "sorry"'] },
	cctv: { name: 'cctv_archive.zip', title: 'The camera archive', on: ['cameras', 'server', 'room'], lines: ['{300-2000} hours of a corridor', '{9-60} people dancing alone', '{2-9} people walking into the same glass door', '1 fox'] },
	mailboxes: { name: 'mailboxes.pst', title: 'Everybody\'s mail', on: ['mail', 'server'], lines: ['{9000-90000} emails', '{4000-8900} of them "thanks!"', '{100-900} replies to all, regretted', '{1-9} affairs, scheduled as "budget review"'] },
	doors: { name: 'door_badges.log', title: 'Who came in, and when', on: ['server', 'token', 'cameras', 'room'], lines: ['{4000-40000} badge swipes', '{30-300} at 03:00', '1 badge that has never left the building', '{2-19} people who only come in for lunch'] },
	invoices: { name: 'invoices_unpaid.zip', title: 'Unpaid invoices', on: ['laptop', 'server', 'mail'], lines: ['{90-900} invoices', '{40-89} reminders', '{12-39} final reminders', '{3-11} final final reminders, one with a drawing'] },
	callcentre: { name: 'recorded_calls.zip', title: 'Recorded calls', on: ['server', 'mail', 'room'], lines: ['{900-9000} calls, recorded for training', '0 trainings', '{40-400} hours of hold music', '{2-9} customers singing along'] },
	backups: { name: 'nightly_backup.tar', title: 'The nightly backup', on: ['server'], lines: ['{100-900} GB', '{200-900} nights', '{1-9} spreadsheets called "final"', '{10-19} called "final2"', '1 called "USE THIS ONE", empty'] }
};

/** A pile's listing, with numbers in it. */
export function bulkListing(bulk: Bulk, between: (min: number, max: number) => number): string {
	return bulk.lines.map((line) => line.replace(/\{(\d+)-(\d+)\}/g, (_, min, max) => between(Number(min), Number(max)).toLocaleString('en-US'))).join('\n');
}

// ── A business's papers ──

export interface Paper {
	names: readonly string[];
	label: string;
	/** What the writer (content_hack_paper.txt) is asked for. */
	ask: string;
	spare: string;
}

/** Papers any business may have lying around, next to the authored ones in hackMarks.ts. */
export const PAPERS: Record<string, Paper> = {
	minutes: {
		names: ['minutes_CONFIDENTIAL.docx', 'meeting_notes.txt'],
		label: 'Minutes of a meeting',
		ask: 'the minutes of an internal meeting, 5 to 8 numbered items, that should never have been written down',
		spare: '1. Apologies. None were offered.\n2. The smell. Still there. Item moved to next month, as last month.\n3. Who keeps ordering the balloons? Silence. The balloons were admired.\n4. Budget. There is one. It is in the drawer that does not open.\n5. Any other business. Dennis asked if we are happy. Meeting closed early.'
	},
	suggestions: {
		names: ['suggestion_box.txt'],
		label: 'The suggestion box',
		ask: 'the contents of the staff suggestion box, 6 to 9 short anonymous notes, with one-line answers from management',
		spare: '"More plants." -> We have a plant.\n"The plant is plastic." -> It is low effort. As are you, Gary.\n"How did you know it was Gary?" -> The handwriting, Gary.\n"Can we have windows?" -> There is a picture of one in the kitchen.\n"I am not Gary." -> Noted, Gary.'
	},
	incident: {
		names: ['incident_report_31.pdf', 'what_happened_tuesday.pdf'],
		label: 'An incident report',
		ask: 'an official incident report about something that happened at this business, with time, place, persons involved, what happened and measures taken',
		spare: 'TIME: 14:20 to 17:45\nPLACE: the small lift\nPERSONS: 6, and a cake\nWHAT HAPPENED: The lift stopped. At 14:50 the cake was discussed. At 15:30 there was a vote. By 16:00 there were two groups.\nINJURIES: a friendship\nMEASURES TAKEN: The lift may no longer carry cake. The birthday has been moved to the stairs.'
	},
	staffchat: {
		names: ['staff_chat_export.txt', 'channel_general.log'],
		label: 'The staff chat',
		ask: 'an excerpt of the staff group chat at this business, 9 to 14 short lines like "name: text", about something the boss must not find out',
		spare: 'Priti: who has the key\nOle: which key\nPriti: THE key\nOle: I thought you had it\nMarge: I gave it to the new guy\nPriti: we do not have a new guy\nMarge: he was very polite\nOle: did he sign anything\nMarge: he signed "the new guy"\nPriti: nobody tell Alan\nAlan: tell me what'
	},
	exitinterview: {
		names: ['exit_interview.docx'],
		label: 'An exit interview',
		ask: 'the notes of an exit interview with somebody leaving this business, 5 to 8 questions with answers, by somebody with nothing left to lose',
		spare: 'Why are you leaving? The question is why I came back after lunch on the first day.\nWhat did you enjoy? The fire drill.\nWas your manager supportive? He held a door once. It was the wrong door.\nWould you recommend us? I have. To people I do not like.\nAnything we could do to keep you? You are standing in front of the exit.'
	},
	training: {
		names: ['training_slides.ppt', 'onboarding_day1.pdf'],
		label: 'Training for new staff',
		ask: 'the notes for the first day of new staff at this business: 6 to 9 rules they are told but customers never are',
		spare: 'SLIDE 1: Welcome! Do not touch anything.\nSLIDE 3: The customer is always right there. Lower your voice.\nSLIDE 4: If the red light is on, it is a normal light that is red.\nSLIDE 6: There are eleven of us. If you count twelve, go home early.\nSLIDE 9: Questions? Please keep them.'
	},
	letterboss: {
		names: ['letter_to_owner_DRAFT.docx', 'resignation_x4.docx'],
		label: 'A letter to the boss',
		ask: 'a letter somebody who works at this business wrote to the owner and never handed in, 70 to 120 words, that gives away what really goes on there',
		spare: 'Dear Sir,\n\nIn eleven years I have never asked what is in the back room. I have signed for it, carried it, and on two occasions fed it.\n\nI would now like to ask.\n\nI would also like Fridays off.\n\nIf I can only have one of these, Fridays.\n\nYours, still,\nT.'
	},
	lostfound: {
		names: ['lost_and_found.xlsx'],
		label: 'Lost and found',
		ask: 'the lost and found list of this business, 7 to 10 rows like "what | where it was found | remark", with a story hiding in it',
		spare: 'umbrella | entrance | nobody ever comes back for these\nleft shoe | corridor\nright shoe | roof\nwedding ring | sink | he says it is not his. his name is in it\nset of keys | the locked room | from the inside\numbrella | entrance | the same one. we gave it back on Monday'
	},
	budget: {
		names: ['real_budget.xlsx', 'costs_DO_NOT_SEND.xlsx'],
		label: 'What it really costs',
		ask: 'the real cost sheet of this business, 7 to 10 lines like "what ..... $amount  (remark)", with things on it no accountant should see',
		spare: 'rent ........................ $2,100\nwages ....................... $6,400\nwages, Uncle Leo ............ $1,800  (does not work here)\nmaking Uncle Leo stay away .. $400\nflowers for the inspector ... $85\nthe inspector ............... $900\ncandles ..................... $310  (do not ask)\nprofit ...................... yes'
	},
	complaints: {
		names: ['complaints_answered.txt', 're_re_re_refund.eml'],
		label: 'A customer who won\'t let go',
		ask: 'a mail exchange between this business and one customer with a complaint, 5 to 8 short mails, in which the business slowly loses',
		spare: 'CUSTOMER: I would like my money back.\nUS: Per our policy, no.\nCUSTOMER: I have read your policy. Page 9 is a recipe.\nUS: That is confidential.\nCUSTOMER: I made it. It was good. I still want my money back.\nUS: How long did you leave it in the oven?\nCUSTOMER: Money first.\nUS: Refund issued. How long?'
	},
	security: {
		names: ['night_guard.log', 'security_round.txt'],
		label: 'The night guard\'s log',
		ask: 'the log of the night guard at this business over one night, 7 to 11 lines like "02:15  text", in which the night turns out not to be quiet',
		spare: '22:00  all quiet\n23:00  all quiet\n00:00  ate my sandwich\n00:10  heard someone eating a sandwich\n01:00  all quiet. checked the kitchen. my mug is washed up\n01:05  I did not wash my mug\n02:00  said "thank you" out loud, to be safe\n02:01  the light went off and on, once. nice of them\n06:00  all quiet. left half a sandwich'
	},
	settlement: {
		names: ['settlement_SIGNED.pdf', 'nda_7.pdf'],
		label: 'Paid to keep quiet',
		ask: 'a short settlement this business had somebody sign: who gets how much, what for, and 4 to 6 numbered things they may never say again. The list gives away what happened',
		spare: 'The business pays Ms Hale $14,000. Ms Hale agrees:\n1. that she slipped\n2. that the floor was dry\n3. that nobody had told us about the floor\n4. not to contact the other four\n5. that there are no other four'
	},
	watchlist: {
		names: ['do_not_serve.xlsx', 'watchlist.xlsx'],
		label: 'The blacklist',
		ask: 'the list this business keeps of people to look out for, 6 to 9 rows like "name or description | since | why | what to do", with one row that says more about the business than about the person',
		spare: 'man, grey coat | March | asks for receipts | say the printer is broken\nMrs Oduya | April | wrote to the council | be nice, record it\ntwo students | May | filming | lights off\ninspector, new one | June | does not take envelopes | find out where she lives\nformer cleaner | always | knows | call me first, not the police'
	},
	staffnotes: {
		names: ['staff_files_PRIVATE.docx', 'notes_on_people.docx'],
		label: 'The manager\'s notes on the staff',
		ask: 'the notes a manager here secretly keeps on 4 to 6 people who work there, a line or two each, meant for nobody. They say as much about the manager as about the staff',
		spare: 'Tomas: cries in the store room at ten past three. Moved the camera so I can see if he is done.\nLina: pregnant. Has not said. Let her go before she does.\nOwen: owes me $300, so does the bad shifts.\nBea: asked for her hours in writing. Watch her.\nAll: they gave me a card. Nobody signed it.'
	},
	callnote: {
		names: ['call_transcript_0418.txt', 'recorded_line_2.txt'],
		label: 'A recorded phone call',
		ask: 'the transcript of a phone call recorded at this business, 9 to 14 short lines, between somebody who works there and somebody outside, who both thought the line was private',
		spare: 'OFFICE: Not on this number.\nCALLER: You did not answer the other one.\nOFFICE: It is in the river.\nCALLER: He came home. He told his wife what he saw.\nOFFICE: What did he see?\nCALLER: The second set of books.\nOFFICE: Offer him the summer house.\nCALLER: And if he says no?\nOFFICE: Then offer it to his wife.'
	},
	warning: {
		names: ['re_safety_concern.eml', 'fwd_I_am_putting_this_in_writing.eml'],
		label: 'A warning nobody listened to',
		ask: 'a mail thread at this business, 4 to 6 short mails with dates, in which somebody warns about a danger and is put off each time, until the last mail',
		spare: '2 May, Ilse: The railing on the back stairs is loose.\n3 May, Office: Noted!\n19 May, Ilse: It is looser. I have put tape on it.\n20 May, Office: Please remove the tape, customers can see it.\n4 June, Ilse: Third time. Somebody will fall.\n11 June, Office: To all staff. Delete any mail about the railing. Ilse\'s things can be collected from the front desk.'
	},
	shredder: {
		names: ['to_shred.txt', 'before_the_audit.docx'],
		label: 'Before the inspection',
		ask: 'the checklist this business made for the day before an inspection, 7 to 10 items, some ticked, of what has to be gone, hidden or rehearsed',
		spare: '[x] real calendar off the wall, nice one up\n[x] fire doors: unlock\n[x] Marek and the others: day off, unpaid, not near the building\n[x] mattresses out of the store room\n[ ] smell\n[x] practise: "we have never had an accident here"\n[ ] Dina keeps laughing when she says it. Dina also day off\n[ ] fire doors: lock again after'
	},
	pricelist: {
		names: ['special_customers.xlsx', 'under_the_counter.xlsx'],
		label: 'The other price list',
		ask: 'the price list for what this business sells to people who know to ask, 6 to 9 lines like "what ..... $amount  (remark)", next to its normal trade',
		spare: 'letter saying you were here ........ $80\nletter, with stamp ................. $140\nsaying you were not here ........... $300\nkeeping a bag, a week .............. $200\nkeeping a bag, no questions ........ $450\nthe bag from March ................. nobody has come. do not open. it leaks'
	},
	affair: {
		names: ['budget_review.ics', 'late_shift_messages.log'],
		label: 'Something between two of them',
		ask: 'messages between two people who work at this business and are hiding something between them, 9 to 13 short lines like "name: text". Nothing sexual on the page',
		spare: 'Rolf: she asked why I smell of your shampoo\nKat: what did you say\nRolf: that we share a sink\nKat: we do not have a sink\nRolf: she wants to come and see the sink\nKat: Rolf\nKat: she does the wages. she is going to see the hotel\nRolf: I put it down as printer ink\nKat: eleven times?'
	},
	rival: {
		names: ['competitor_analysis.pdf', 'operation_neighbour.docx'],
		label: 'The plan against the competition',
		ask: 'a secret plan by this business to get the better of a competitor, 6 to 9 lines, far too detailed',
		spare: 'PHASE 1: Park in front of their door.\nPHASE 2: They have parked in front of ours. Reassess.\nPHASE 3: Send Linda in as a customer.\nPHASE 4: Linda says it is very good there.\nPHASE 5: Get Linda back.\nPHASE 6: Linda works there now. She sends her regards, and a voucher.'
	}
};

/**
 * What a business's paper is like, dealt per paper like SECRET_KINDS: half of
 * them are comedy.
 */
export const PAPER_KINDS: readonly SecretKind[] = [
	{
		weight: 5,
		like: "DEADPAN COMEDY. Everybody in it is completely serious. The joke is in what they take for normal, and nobody explains it.",
		about: [
			'a rule or habit there that got completely out of hand',
			'a small feud between people who work there, fought with official means',
			'something the business is hopelessly bad at, and how it covers for that',
			'a customer or visitor nobody knows how to deal with',
			'an object or animal on the premises that has become a problem',
			'something the business tells its customers that is plainly not true, and the trouble it takes to keep that up',
			'an idea from the boss that everybody has to pretend is working',
			'a mystery among the staff that is being investigated far too thoroughly',
			'a job there that nobody can explain, and the person who has it'
		]
	},
	{
		weight: 2,
		like: 'A SCANDAL. Greedy, cynical and believable: the reader should be angry. No jokes. The people in it know exactly what they are doing, and write about it as routine.',
		about: [
			'how customers are cheated, who came up with it and what it brings in',
			'someone got hurt because of the business, and what was done to bury it',
			'who gets paid to look the other way, and what they look away from',
			'how the people who work there are used, and what happens to the ones who complain',
			'what is really in the thing they sell, or what really happens to it',
			'what they collect on people who come in, and who they sell it to'
		]
	},
	{
		weight: 1,
		like: 'CREEPY. It starts as ordinary paperwork, and by the end the reader does not want to go near the place. No jokes and no explanation, and nothing openly supernatural.',
		about: [
			'someone who comes there again and again, and what the staff have noticed about them',
			'a part of the building the staff are told to stay out of, and what was found there',
			'someone who worked there, stopped turning up, and is not to be asked about',
			'somebody on the staff who takes an interest in a customer that goes much too far',
			'something that keeps being found there, and that they have agreed not to report'
		]
	},
	{
		weight: 1,
		like: 'HUMILIATING. Somebody at the business is exposed, and the reader cringes for them. Real shame, not a cute mishap.',
		about: [
			'the boss makes a fool of themselves over somebody who works there',
			'somebody was caught doing something disgusting at work, and it has to be put in writing',
			'the success the business boasts about is made up, and somebody important is about to notice',
			'something private went to everybody there by mistake'
		]
	},
	{
		weight: 1,
		like: 'SAD. A real person shows through the paperwork, and it hurts. Plain and restrained, with nothing sweet or comforting about it.',
		about: [
			'somebody has given the place their whole life, and what they get for it',
			'the business is finished, and one person has not told the others',
			'a customer who only comes because they have nobody else, and how the business deals with that'
		]
	}
];

// ── What happens while you're in there ──

/** Something you notice on opening a machine. `noise` moves the trace. `{who}` is its owner. */
export interface Moment {
	text: string;
	noise?: number;
}

export const MOMENTS: Partial<Record<NodeKind, readonly Moment[]>> = {
	router: [
		{ text: 'The wifi is called "Definitely Not The Neighbours".' },
		{ text: 'Fourteen devices connected. One of them is a toothbrush.' },
		{ text: 'Password on a sticky note, says the setup photo. You did it the hard way.' },
		{ text: 'Somebody next door is on this network too. They are watching a film about a submarine.' },
		{ text: 'Factory settings, since 2016.' }
	],
	phone: [
		{ text: 'The torch is on. It has been on since Sunday.' },
		{ text: '41 percent battery, 212 unread messages, one of them "??".' },
		{ text: 'The screen lights up on a bedside table. {who} turns over. Nobody breathes.', noise: 4 },
		{ text: 'Front camera: a ceiling, a fan, half an ear.' },
		{ text: 'An alarm goes off in there, and is snoozed. While they fumble, nobody looks at the network.', noise: -5 },
		{ text: 'Lock screen: a photo of a group. One face is scratched out with the markup tool.' }
	],
	oldphone: [
		{ text: 'Cracked, three systems out of date, and still plugged in. Somebody keeps it charged.' },
		{ text: 'The last call was four years ago. It lasted two seconds.' }
	],
	laptop: [
		{ text: '63 tabs open. One is playing music, and nobody knows which.' },
		{ text: 'The webcam light comes on by itself. {who} is right there, eating cereal, and has not noticed.', noise: 3 },
		{ text: 'Somebody is typing. You wait. They delete all of it and close the lid.' },
		{ text: 'An update starts installing. 1 percent. It hides you nicely.', noise: -6 },
		{ text: 'Desktop: 340 icons and a picture of a lake.' }
	],
	tablet: [
		{ text: 'Sticky, by the look of the camera. A cartoon is paused at the scary part.' },
		{ text: 'A recipe is open: "Dinner for one". It has been scaled up to two, then back.' }
	],
	watch: [
		{ text: 'Heart rate: 58. They have no idea you are here.' },
		{ text: 'Heart rate: 141. Either they are running, or they know.', noise: 3 },
		{ text: 'It tells {who} to stand up. They do. It was you.' }
	],
	console: [
		{ text: 'A match is on. {who} blames the lag, and it is you.', noise: 3 },
		{ text: 'Parental controls are on. There are no children here.' },
		{ text: 'Nine players online say hello to you. You say hello back.' }
	],
	car: [
		{ text: 'Parked, engine cold. The last thing it heard was somebody singing, badly, with all their heart.' },
		{ text: 'It is moving. The wipers go once. That was you.', noise: 4 },
		{ text: 'The seat remembers two drivers. Only one of them is on the insurance.' }
	],
	home: [
		{ text: 'The speaker is listening. For once you are listening to the speaker.' },
		{ text: 'The fridge has sent eleven reminders about the milk.' },
		{ text: 'A lamp blinks as you come in. In the living room somebody says: "Not again."', noise: 3 },
		{ text: 'The robot vacuum has a map of the whole flat. One room is marked "no".' }
	],
	cloud: [
		{ text: 'Storage full. Storage has been full for three years.' },
		{ text: 'Shared with two people. One of them has not logged in since the summer.' },
		{ text: '"Upgrade now?" No.' }
	],
	nas: [
		{ text: 'It hums in a cupboard behind the coats. Someone has stuck a face on it.' },
		{ text: 'Four disks. One has been failing politely since spring.' }
	],
	work: [
		{ text: 'A status light says "in a meeting". There is no meeting.' },
		{ text: 'The company\'s own spyware is on here. It takes you for {who}, and gives you a productivity score of 94.', noise: -4 }
	],
	bank: [
		{ text: '"Welcome back." It says that to everyone.' },
		{ text: 'The last transfer was called "dont ask".' },
		{ text: 'A banner offers you a loan. You are being robbed at the same time as them.' }
	],
	token: [
		{ text: 'Six digits, new every thirty seconds. You catch it on the turn.' },
		{ text: 'It asks if this was you. You say yes.' }
	],
	server: [
		{ text: 'Up for 1,904 days. Nobody dares to restart it.' },
		{ text: 'There is a note in the login message: "If you can read this, call Steve." Steve left.' },
		{ text: 'Another process is copying things out of here, slowly, for years. Not yours.' },
		{ text: 'A backup starts. In that much traffic nobody will find you.', noise: -5 }
	],
	mail: [
		{ text: '8,112 unread. The newest one is called "is anyone reading these".' },
		{ text: 'Somebody is out of office. Everybody is out of office.' },
		{ text: 'An alert goes out about "a suspicious login". It lands in spam.', noise: 2 }
	],
	cameras: [
		{ text: 'Camera 3 shows a man asleep in front of a picture of camera 3.' },
		{ text: 'One camera is pointed at another camera.' }
	],
	room: [
		{ text: 'It was never meant to be on the network. It is on the network.' },
		{ text: 'Password policy: none. Dust: plenty.' },
		{ text: 'Something in there switches on. Someone will have heard that.', noise: 4 }
	]
};

/** Somebody else is already in: they take the heat with them. */
export const INTRUDERS: readonly Moment[] = [
	{ text: 'You are not alone in here. A cursor moves by itself, stops, and types: "after you". It leaves, and takes the trace along.', noise: -10 },
	{ text: 'Someone left a text file on the screen: "already took the good stuff, sorry. left you the logs. - moth"', noise: -6 },
	{ text: 'Another hacker is copying the same folder. You both stop. You both go on.', noise: 5 }
];

/** Bait: a machine put there for people like you. */
export const BAIT_LABELS = ['Backup (passwords)', 'DO NOT OPEN', 'old_accounts', 'Private, private'] as const;
export const BAIT: Moment = { text: 'Empty, except for one file: "smile.txt". It was bait, and the trace jumps.', noise: 10 };

/** Machines that aren't on the map until you're on the one that leads to them. */
export const HIDDEN_LABELS = {
	person: ['A second phone', 'A phone nobody mentioned', 'The phone in the drawer'],
	mark: ['An unlisted server', 'The other set of books', 'A computer under the stairs']
} as const;

/** What another hacker left behind: a can of smoke, for you to keep. */
export const KIT = { id: 'kit', name: 'not_yours.bin', title: 'a can of Smoke somebody left behind' } as const;
/** Word from the inside, lying around at a business. */
export const TIP = { id: 'tip', name: 'do_not_forward.eml' } as const;
