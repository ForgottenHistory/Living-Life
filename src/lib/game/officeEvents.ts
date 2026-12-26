/**
 * Things that happen at the office at the top of an hour, while you're trying
 * to work ($lib/game/office.ts). Authored: a text, a few choices, what comes
 * of them. Small stories run over days through `flags`: an outcome sets one,
 * a later event needs it. Shared by client and server, pure.
 *
 * Texts may use `{who}`, one of your actual coworkers (a library character),
 * in events with `who`, and the staff by their id: `{voss}` for whoever from
 * the library is your boss in this life, `{voss:she|he|they}` for the words
 * that go with them (`fillOffice`). `talk` reaches characters' scenarios and uses
 * `{user}`. Event and choice ids and flags are stored; a new event is only data.
 */
import type { SkillId } from './skills';
import { PRONOUNS, getStaff, type OfficeCast, type StaffId } from './office';

export interface OfficeEffects {
	focus?: number;
	/** Performance, counted at the end of the day. */
	standing?: number;
	team?: number;
	money?: number;
	/** Hours of your own pay, so it's worth something at every rank. */
	payHours?: number;
	/** Points of work on your project. */
	project?: number;
	hunger?: number;
	fatigue?: number;
	/** Relationship points with `{who}`, if they're in your phone. */
	points?: number;
	/** You learn something about them for your collection. */
	find?: StaffId;
	/** You learn what one of them likes or can't stand in a meeting. */
	taste?: StaffId;
}

export interface OfficeOutcome {
	text: string;
	tone?: 'good' | 'bad' | 'neutral';
	effects?: OfficeEffects;
	flag?: string;
	talk?: string;
}

export interface OfficeChoice {
	id: string;
	label: string;
	/** Paid up front. */
	cost?: number;
	/** Uses up something you know about them; only offered when you do. */
	needsFind?: StaffId;
	odds?: { base: number; skill?: SkillId; perLevel?: number };
	outcome: OfficeOutcome;
	fail?: OfficeOutcome;
}

export interface OfficeEvent {
	id: string;
	title: string;
	text: string;
	/** Needs a coworker of yours. */
	who?: boolean;
	minRank?: number;
	maxRank?: number;
	/** Flags that have to be set, and ones that mustn't be. */
	needs?: string;
	unless?: string;
	/** Once in a life. */
	once?: boolean;
	/** Only from, and before, these hours. */
	from?: number;
	until?: number;
	choices: readonly OfficeChoice[];
}

/** Experience for trying something that takes a skill. */
export const OFFICE_EVENT_XP = 6;

export const OFFICE_EVENTS: readonly OfficeEvent[] = [
	// ── Everyday ──
	{
		id: 'reply-all',
		title: 'Reply all',
		text: 'Somebody in Legal has replied to all four thousand employees with "Thanks!". Now people are replying to all to ask people to stop replying to all. Your inbox is making one continuous noise.',
		choices: [
			{ id: 'join', label: 'Reply all: "Unsubscribe"', odds: { base: 0.5, skill: 'charisma', perLevel: 0.05 },
				outcome: { text: 'It is the funniest thing to happen on this floor since the fire. People come by your desk to shake your hand.', tone: 'good', effects: { team: 8 } },
				fail: { text: 'It lands at the exact second the chairman replies all to say this isn\'t funny. Yours is directly underneath his.', tone: 'bad', effects: { standing: -2, team: 3 } } },
			{ id: 'mute', label: 'Mute it and work', outcome: { text: 'By the time you look up, there have been nine hundred. Two people have become engaged.', tone: 'neutral', effects: { focus: 4 } } },
			{ id: 'fix', label: 'Ring {gil} in the basement', outcome: { text: '{gil} picks up, listens, and pulls something out of a wall. The noise stops. So does the heating. "You never called me," says {gil}.', tone: 'good', effects: { standing: 1, taste: 'gil' } } }
		]
	},
	{
		id: 'printer',
		title: 'PC LOAD LETTER',
		text: 'The printer has your document, everybody else\'s documents, and a small flashing message that means nothing in any language. A queue has formed. The queue is looking at you.',
		choices: [
			{ id: 'open', label: 'Open the side panel', odds: { base: 0.35, skill: 'logic', perLevel: 0.08 },
				outcome: { text: 'You remove a single paperclip. It roars into life and prints everything since Tuesday. Somebody claps.', tone: 'good', effects: { team: 7, standing: 1 } },
				fail: { text: 'There is a pop, and then toner. You are a slightly different colour until you get home.', tone: 'bad', effects: { focus: -12, team: 2 } } },
			{ id: 'kick', label: 'Kick it', odds: { base: 0.4, skill: 'strength', perLevel: 0.06 },
				outcome: { text: 'One kick, low and to the left. It prints. Nobody speaks. You walk back to your desk like someone leaving an explosion.', tone: 'good', effects: { team: 10 } },
				fail: { text: 'It prints a single page that says only "ow". You limp.', tone: 'bad', effects: { fatigue: 5, team: 4 } } },
			{ id: 'walk', label: 'Back away slowly', outcome: { text: 'You were never here. It is still flashing when you go home.', tone: 'neutral' } }
		]
	},
	{
		id: 'cake',
		title: 'There is cake',
		text: 'It is somebody\'s birthday. Thirty people stand around a cake with a plastic knife, singing at a man you have never seen before.',
		from: 13,
		choices: [
			{ id: 'corner', label: 'Take a corner piece', outcome: { text: 'Icing on two sides. You eat it standing up and for four minutes nothing is wrong.', tone: 'good', effects: { hunger: -25, focus: 8 } } },
			{ id: 'speech', label: 'Give a short speech about him', odds: { base: 0.35, skill: 'charisma', perLevel: 0.07 },
				outcome: { text: 'You make up everything, including his name. He cries. It turns out it was all true.', tone: 'good', effects: { team: 12, hunger: -15 }, talk: '{user} gave a birthday speech at the office for a man they had never met, and it made him cry.' },
				fail: { text: 'You call him Steve. He is not Steve. Steve is the one he took the job from, after the accident.', tone: 'bad', effects: { team: -6, hunger: -15 } } },
			{ id: 'skip', label: 'Stay at your desk', outcome: { text: 'Twenty-nine people come past with cake and tell you there\'s cake.', tone: 'neutral', effects: { project: 6, team: -2 } } }
		]
	},
	{
		id: 'yoga',
		title: 'Wellness hour',
		text: '{imogen} from HR has booked a wellness instructor. It is mandatory to be relaxed. There are mats.',
		choices: [
			{ id: 'join', label: 'Lie down on a mat', outcome: { text: 'You close your eyes to the sound of thirty accountants breathing. You wake up with a carpet pattern on your cheek.', tone: 'good', effects: { focus: 22, fatigue: -5 } } },
			{ id: 'lead', label: 'Do the difficult pose', odds: { base: 0.2, skill: 'fitness', perLevel: 0.12 },
				outcome: { text: 'You hold it. The instructor stops talking. Someone from Research takes notes.', tone: 'good', effects: { team: 9, focus: 10 } },
				fail: { text: 'Something in your back says a word. You are helped to a chair, a normal one.', tone: 'bad', effects: { fatigue: 12, team: 5 } } },
			{ id: 'hide', label: 'Hide in the stationery cupboard', outcome: { text: 'There are four others in there already. You nod. Nobody will ever mention it.', tone: 'neutral', effects: { team: 5 } } }
		]
	},
	{
		id: 'trent-desk',
		title: '{trent} is in your chair',
		text: 'You come back to find {trent:full} sitting at your desk with {trent:her|his|their} feet up, looking out of your window. "Just seeing how it feels," {trent:she says|he says|they say}.',
		choices: [
			{ id: 'smile', label: '"Take your time, {trent}"', outcome: { text: '{trent} takes eleven minutes, and adjusts the chair. It will never go back.', tone: 'neutral', effects: { focus: -8, taste: 'trent' } } },
			{ id: 'spin', label: 'Spin the chair', odds: { base: 0.55, skill: 'strength', perLevel: 0.05 },
				outcome: { text: '{trent} goes round three times and comes to rest facing {voss}, who has been there a while. "{trent}," {voss:she says|he says|they say}. "My office."', tone: 'good', effects: { team: 9, standing: 1 } },
				fail: { text: '{trent} goes round once and kicks over your coffee, into your keyboard, onto your trousers.', tone: 'bad', effects: { focus: -14 } } },
			{ id: 'lean', label: 'Ask, quietly, about what you found', needsFind: 'trent', outcome: { text: 'The colour leaves {trent:her|him|them} from the top down. {trent} wipes the chair with a sleeve, and from then on there\'s coffee on your desk on Tuesdays.', tone: 'good', effects: { focus: 15, team: 5 }, flag: 'trent-tamed' } }
		]
	},
	{
		id: 'trent-credit',
		title: 'Funny, that\'s your slide',
		text: '{trent} is showing {voss} something on a laptop. You recognise the font. You recognise the typo. It\'s your work, with {trent}\'s name on it.',
		unless: 'trent-tamed',
		choices: [
			{ id: 'typo', label: '"Ask {trent:her|him|them} what the typo means"', odds: { base: 0.4, skill: 'logic', perLevel: 0.07 },
				outcome: { text: '{voss} asks. {trent} explains that "pubic consultation" is an industry term. The silence is one of the best things you\'ve ever heard.', tone: 'good', effects: { standing: 4, team: 6 }, talk: 'a colleague at the office tried to steal {user}\'s work and got caught by {user}\'s own typo.' },
				fail: { text: '"I put it there to see who was paying attention," says {trent}. {voss} likes that. {voss} likes that a lot.', tone: 'bad', effects: { standing: -2 } } },
			{ id: 'let', label: 'Let {trent:her|him|them} have it, with all its mistakes', outcome: { text: 'By four o\'clock someone in Legal has read page six. {trent} has been in the glass room for an hour with the blinds down.', tone: 'good', effects: { standing: 1, focus: 6 } } },
			{ id: 'scene', label: 'Make a scene', outcome: { text: 'You make a very good scene. People roll their chairs over. Nothing is resolved, but everyone feels it was worth it.', tone: 'neutral', effects: { standing: -2, team: 8, focus: -6 } } }
		]
	},
	{
		id: 'elevator',
		title: 'Eleven floors with the chairman',
		text: 'The lift doors open and it\'s him: the chairman, alone, holding a yoghurt. The doors close behind you. He looks at you as if you might be furniture.',
		choices: [
			{ id: 'pitch', label: 'Pitch him something', odds: { base: 0.2, skill: 'charisma', perLevel: 0.08 },
				outcome: { text: 'You talk for eleven floors. "Hm," he says, which people upstairs will tell you is the most he\'s said since spring. Something arrives in your pay.', tone: 'good', effects: { standing: 5, payHours: 4 }, talk: '{user} got stuck in the lift with the chairman of their company and talked their way into a bonus.' },
				fail: { text: 'You say "synergy" and then, somehow, "mummy". There are nine floors left.', tone: 'bad', effects: { focus: -15, standing: -1 } } },
			{ id: 'yoghurt', label: 'Ask about the yoghurt', outcome: { text: 'It\'s peach. He tells you about it. He gets out at the wrong floor, a little happier.', tone: 'good', effects: { standing: 2 } } },
			{ id: 'silence', label: 'Watch the numbers go up', outcome: { text: 'Both of you watch the numbers go up. It\'s the best meeting you\'ve had all week.', tone: 'neutral', effects: { focus: 5 } } }
		]
	},
	{
		id: 'fire-drill',
		title: 'Fire drill',
		text: 'The alarm goes. Everyone walks down six flights with their coats on and stands in the car park, being counted by {imogen}, who has a special jacket.',
		choices: [
			{ id: 'stand', label: 'Stand where you\'re told', outcome: { text: 'You are counted three times and get three different numbers. The sun is out, though.', tone: 'neutral', effects: { focus: 12 } } },
			{ id: 'home', label: 'Slip off for a coffee', cost: 4, odds: { base: 0.7 },
				outcome: { text: 'You drift back in with the smokers, holding a flat white. Nobody noticed. It\'s the best four dollars you\'ve ever spent.', tone: 'good', effects: { focus: 24 } },
				fail: { text: 'According to {imogen}\'s list, you died. There has been an email. You have to sign something to be alive again.', tone: 'bad', effects: { standing: -2, focus: 12, team: 6 }, talk: '{user} was declared dead in an office fire drill because they had gone for coffee.' } },
			{ id: 'floor', label: 'Stay up there, alone', outcome: { text: 'The whole floor to yourself. You open one drawer. Then another.', tone: 'good', effects: { find: 'imogen' } } }
		]
	},
	{
		id: 'survey',
		title: 'The anonymous survey',
		text: 'HR would like your honest thoughts, completely anonymously. The form already has your name on it.',
		choices: [
			{ id: 'praise', label: 'Everything is wonderful', outcome: { text: '{imogen} passes your desk an hour later and touches it, lightly, with one finger. "Thank you," {imogen:she says|he says|they say}.', tone: 'neutral', effects: { standing: 1, team: -2 } } },
			{ id: 'honest', label: 'Tell the truth', odds: { base: 0.45, skill: 'creativity', perLevel: 0.06 },
				outcome: { text: 'It gets read out, anonymously, to the whole floor. Everybody knows. You get a small round of applause at the coffee machine, and they fix the chairs.', tone: 'good', effects: { team: 14 } },
				fail: { text: '"We\'ve had some feedback," {voss} tells the room, looking only at you, "which I won\'t be discussing with anyone in particular."', tone: 'bad', effects: { standing: -3, team: 5 } } },
			{ id: 'trent', label: 'Fill it in as {trent}', outcome: { text: '{trent} has been asked to talk to someone about "the feelings". {trent:She seems|He seems|They seem} lighter, actually.', tone: 'good', effects: { team: 4, focus: 5 } } }
		]
	},
	{
		id: 'camera',
		title: 'You were not on mute',
		text: 'You have been on a video call for forty minutes. You have also been on camera, and not on mute, and you\'ve been eating crisps and narrating it.',
		choices: [
			{ id: 'freeze', label: 'Pretend the picture has frozen', odds: { base: 0.4, skill: 'charisma', perLevel: 0.06 },
				outcome: { text: 'You hold completely still for two minutes with a crisp halfway to your mouth. They believe it. A legend is born.', tone: 'good', effects: { team: 10 } },
				fail: { text: 'A bird goes past the window behind you. "The bird moved," says somebody in Berlin.', tone: 'bad', effects: { standing: -2, team: 6 } } },
			{ id: 'own', label: 'Offer them a crisp', outcome: { text: 'There\'s a long pause, and then the client asks what flavour. The rest of the call goes rather well.', tone: 'good', effects: { standing: 1, project: 8 } } }
		]
	},
	{
		id: 'overtime',
		title: 'A quick favour',
		text: '{voss} appears next to your desk without having walked there. "I need this by lunch," says {voss}, and puts down something the size of a phone book. It is after lunch.',
		from: 13,
		choices: [
			{ id: 'yes', label: 'Do it', outcome: { text: 'You do it. It\'s good. {voss} doesn\'t say so, but puts it down gently.', tone: 'good', effects: { standing: 4, focus: -22, fatigue: 4 } } },
			{ id: 'bluff', label: 'Hand over last year\'s', odds: { base: 0.4, skill: 'logic', perLevel: 0.05 },
				outcome: { text: 'You change the year on the cover. "Quick," says {voss}, and almost smiles. It\'s frightening.', tone: 'good', effects: { standing: 4 } },
				fail: { text: '{voss} wrote last year\'s.', tone: 'bad', effects: { standing: -5 } } },
			{ id: 'trent', label: '"{trent} has more on that than I do"', outcome: { text: '{voss} turns to look at {trent}, slowly, like a gun on a ship.', tone: 'neutral', effects: { team: -3, focus: 4 } } }
		]
	},
	{
		id: 'intern',
		title: 'The intern has a question',
		text: 'The intern has been here for three weeks and has a notebook full of very good questions. "Sorry," they whisper. "What do we actually do?"',
		choices: [
			{ id: 'honest', label: '"Nobody knows"', outcome: { text: 'They write it down, and underline it. By Friday they\'ll have worked it out, and be running a department.', tone: 'neutral', effects: { team: 4 } } },
			{ id: 'teach', label: 'Sit with them for a bit', outcome: { text: 'Explaining it, you understand it yourself for the first time. The intern does half your slides in twenty minutes.', tone: 'good', effects: { project: 16, team: 5, focus: -6 } } },
			{ id: 'coffee', label: 'Send them for coffee', outcome: { text: 'They come back with the best coffee you\'ve ever had, and a look you\'ll remember.', tone: 'neutral', effects: { focus: 16, team: -5 } } }
		]
	},
	{
		id: 'phone-nobody',
		title: 'The phone nobody answers',
		text: 'It\'s ringing again: the phone on the empty desk by the pillar. It has rung every day at this time since you started. Everyone on the floor is suddenly very busy.',
		once: true,
		choices: [
			{ id: 'answer', label: 'Answer it', outcome: { text: 'An old woman\'s voice. "Is that {basil}?" You say no. "Good," she says. "Tell {basil:her|him|them} Thursday." She hangs up. You pass it on, and {basil} puts on a hat and goes home early, whistling.', tone: 'good', effects: { find: 'basil', team: 6 } } },
			{ id: 'unplug', label: 'Unplug it', outcome: { text: 'You pull the cable out of the wall. It keeps ringing for another minute.', tone: 'neutral', effects: { focus: -5 } } },
			{ id: 'busy', label: 'Be very busy too', outcome: { text: 'You stare at a spreadsheet until it stops. The whole floor breathes out.', tone: 'neutral' } }
		]
	},
	{
		id: 'headhunter',
		title: 'A quiet word',
		text: 'A man you half recognise from the lobby leans on your partition. He\'s from the firm across the street. "We hear things," he says. "About you. Good things. We\'d pay for a look at what you\'re working on."',
		minRank: 1,
		choices: [
			{ id: 'sell', label: 'Sell him a look', odds: { base: 0.6, skill: 'logic', perLevel: 0.03 },
				outcome: { text: 'An envelope changes hands in the stairwell. He photographs page one, which is the title.', tone: 'good', effects: { payHours: 5 } },
				fail: { text: 'He\'s from {imogen}. There is no firm across the street. It\'s a car park.', tone: 'bad', effects: { standing: -8, team: -5 } } },
			{ id: 'fake', label: 'Sell him the fun run sign-up sheet', odds: { base: 0.45, skill: 'charisma', perLevel: 0.06 },
				outcome: { text: 'He reads it very seriously, pays, and tells you it "explains a lot".', tone: 'good', effects: { payHours: 4, team: 5 } },
				fail: { text: 'He knows a fun run when he sees one. He leaves, sadly.', tone: 'neutral' } },
			{ id: 'report', label: 'Tell {voss}', outcome: { text: '"I know," says {voss}. "I sent him," and writes a tick next to your name on a list of ticks and crosses.', tone: 'good', effects: { standing: 3 } } }
		]
	},
	{
		id: 'reorg',
		title: 'Men with clipboards',
		text: 'Two consultants have been walking about for days, writing things down. Today they pull up chairs on either side of you. "So," says one, warmly. "What would you say you do here?"',
		choices: [
			{ id: 'jargon', label: 'Speak their language', odds: { base: 0.35, skill: 'charisma', perLevel: 0.07 },
				outcome: { text: '"I own the interface," you say. They look at each other. They\'ve waited years for this. Your name moves to the short list, the good one.', tone: 'good', effects: { standing: 5 } },
				fail: { text: 'You say you\'re "a kind of bridge". They write down "bridge", and then a question mark.', tone: 'bad', effects: { standing: -3 } } },
			{ id: 'ask', label: 'Ask what they do', outcome: { text: 'It goes quiet. One of them takes off his glasses. "Do you know," he says, "nobody\'s ever asked." You talk for an hour. He\'s going to open a bakery.', tone: 'good', effects: { team: 10, focus: -8 }, talk: '{user} talked a management consultant into quitting to open a bakery.' } },
			{ id: 'basil', label: 'Point at {basil}', outcome: { text: 'They go over to {basil}. They come back pale, and leave the building. The clipboards are still on {basil:her|his|their} desk.', tone: 'good', effects: { taste: 'basil', team: 3 } } }
		]
	},
	{
		id: 'team-crisis',
		title: 'Your team would like a word',
		text: 'All six of them are standing at your desk in a line. They have elected a spokesperson. The spokesperson has notes. It\'s about the thermostat.',
		minRank: 3,
		choices: [
			{ id: 'rule', label: 'Set it yourself: 21 degrees', odds: { base: 0.4, skill: 'charisma', perLevel: 0.06 },
				outcome: { text: 'You say it like a judge. All six are equally unhappy, which is how you know it\'s fair.', tone: 'good', effects: { team: 8, standing: 2 } },
				fail: { text: 'By lunch there are two teams of three, and a line of tape on the carpet.', tone: 'bad', effects: { team: -10 } } },
			{ id: 'dummy', label: 'Give them a thermostat that isn\'t connected', outcome: { text: 'They adjust it all day. Everybody feels much better. {gil} gives you a small nod, one professional to another.', tone: 'good', effects: { team: 10, taste: 'gil' } } },
			{ id: 'buy', label: 'Buy six small fans', cost: 90, outcome: { text: 'Everyone gets their own weather. The noise is like an airfield, but a happy one.', tone: 'good', effects: { team: 16 } } }
		]
	},
	{
		id: 'budget',
		title: 'Spend it or lose it',
		text: 'It\'s the end of the budget year. {dolores} is at your door with a number written on a piece of paper. "If it isn\'t gone by five," {dolores:she says|he says|they say}, "they\'ll know we never needed it."',
		minRank: 4,
		choices: [
			{ id: 'chairs', label: 'Chairs for everybody', outcome: { text: 'They arrive the same afternoon. Grown adults are racing them down the corridor. You\'ve never been so popular.', tone: 'good', effects: { team: 20 } } },
			{ id: 'project', label: 'Put it all into your project', outcome: { text: 'You hire a man with a drone. You\'re not sure what for, but the slides look incredible.', tone: 'good', effects: { project: 40 } } },
			{ id: 'pocket', label: '"Consultancy fees"', odds: { base: 0.55, skill: 'logic', perLevel: 0.03 },
				outcome: { text: 'You invoice yourself, approve it, and thank yourself for the prompt payment. {dolores} files it without a word, in green ink.', tone: 'good', effects: { payHours: 14 } },
				fail: { text: '{dolores} reads it for a long time. "I always find it, you know," says {dolores}, and picks up the phone.', tone: 'bad', effects: { standing: -12, team: -8 } } }
		]
	},

	// ── With your actual coworkers ──
	{
		id: 'who-cover',
		title: 'Cover for them',
		text: '{who} leans over the partition. "I need to not be here for an hour. If anyone asks, I\'m at the dentist." They have already got their coat on.',
		who: true,
		choices: [
			{ id: 'yes', label: '"Which tooth?"', odds: { base: 0.65, skill: 'charisma', perLevel: 0.05 },
				outcome: { text: '{voss} does ask. You give {voss:her|him|them} so much detail about the root canal that {voss:she has|he has|they have} to sit down. {who} owes you one.', tone: 'good', effects: { points: 8, team: 4 } },
				fail: { text: 'You say dentist. {dolores}, at the same moment, says funeral. {voss} looks from one of you to the other.', tone: 'bad', effects: { points: 5, standing: -3 } } },
			{ id: 'join', label: 'Go with them', outcome: { text: 'It isn\'t the dentist. It\'s a milkshake place with a view of the river. Neither of you mentions work once.', tone: 'good', effects: { points: 10, focus: 25, standing: -2, hunger: -20 } } },
			{ id: 'no', label: '"I can\'t lie to {voss}"', outcome: { text: '"No," says {who}, taking the coat off again. "Nobody can."', tone: 'neutral', effects: { points: -3 } } }
		]
	},
	{
		id: 'who-spreadsheet',
		title: 'It says #REF!',
		text: '{who} has been staring at the same spreadsheet for so long that the screen has gone to sleep. "It was fine," they say. "And then I touched it."',
		who: true,
		choices: [
			{ id: 'fix', label: 'Fix it', odds: { base: 0.45, skill: 'logic', perLevel: 0.08 },
				outcome: { text: 'It was one missing bracket, on a tab called "DO NOT". {who} looks at you as if you\'d delivered a baby.', tone: 'good', effects: { points: 8, team: 4 } },
				fail: { text: 'Now both your computers say it.', tone: 'bad', effects: { points: 3, focus: -10 } } },
			{ id: 'delete', label: 'Delete it, together, holding hands', outcome: { text: 'You press the key at the same time. Nobody ever asks about it. Nobody was ever going to.', tone: 'good', effects: { points: 7, focus: 5 } } },
			{ id: 'busy', label: '"Have you tried {gil}?"', outcome: { text: 'You hear them go down the stairs to the basement. You don\'t hear them come up for some time.', tone: 'neutral', effects: { points: -2 } } }
		]
	},
	{
		id: 'who-bet',
		title: 'A small wager',
		text: '{who} slides a folded note onto your desk. "Twenty dollars says {voss} uses the word \'granular\' before the end of the day."',
		who: true,
		choices: [
			{ id: 'take', label: 'Take the bet', cost: 20, odds: { base: 0.4 },
				outcome: { text: '{voss} gets as far as "gran", looks at you both, and says "detailed". You\'ll never know how. {who} pays up.', tone: 'good', effects: { money: 40, points: 4 } },
				fail: { text: '"Let\'s get granular," says {voss}, before you\'ve even unfolded the note.', tone: 'bad', effects: { points: 4 } } },
			{ id: 'rig', label: 'Take it, then ask {voss:her|him|them} about sand', cost: 20, odds: { base: 0.55, skill: 'charisma', perLevel: 0.04 },
				outcome: { text: 'You get {voss} to say everything but: fine, gritty, "sort of beachy". {who} watches it happen with real respect, and pays.', tone: 'good', effects: { money: 40, points: 7, team: 3 } },
				fail: { text: '"Do you mean granular?" says {voss}. "Is this about sand? Are you all right?"', tone: 'bad', effects: { points: 6, standing: -1 } } },
			{ id: 'no', label: 'Not today', outcome: { text: '{voss} says it four times. It would have cost you twenty dollars and been worth it.', tone: 'neutral' } }
		]
	},
	{
		id: 'who-blame',
		title: 'Somebody has to say it was them',
		text: 'The wrong file went to the wrong client. {who} sent it. {voss} is walking the row of desks, asking one person at a time. {who} is looking at the floor.',
		who: true,
		choices: [
			{ id: 'take', label: 'Say it was you', outcome: { text: '{voss} looks at you for a long time, and then at {who}. "Hm," {voss:she says|he says|they say}. {voss:She knows|He knows|They know}. It still goes on your record. {who} doesn\'t know what to say, for once.', tone: 'neutral', effects: { points: 16, standing: -5, team: 10 }, talk: '{user} took the blame at work for a coworker\'s mistake.' } },
			{ id: 'trent', label: 'Say it was {trent}', odds: { base: 0.5, skill: 'charisma', perLevel: 0.05 },
				outcome: { text: 'It\'s so believable that {trent} apologises.', tone: 'good', effects: { points: 10, team: 5 } },
				fail: { text: '{trent} has been on holiday since Monday. You\'d all enjoyed it so much that you\'d forgotten why.', tone: 'bad', effects: { standing: -4, points: 5 } } },
			{ id: 'quiet', label: 'Keep typing', outcome: { text: '{who} puts their hand up. It\'s a long walk to the glass room.', tone: 'bad', effects: { points: -8, team: -4 } } }
		]
	},

	// ── Who's eating the lunches ──
	{
		id: 'fridge-1',
		title: 'The fridge',
		text: 'Your lunch is gone. In its place there\'s an empty tub, rinsed, and a note: "Thank you. A little dry." It\'s the ninth this month. Nobody\'s sandwich is safe.',
		once: true,
		choices: [
			{ id: 'investigate', label: 'This ends now', outcome: { text: 'You bag the note. People gather round. Someone finds you a lamp to point at things. The floor hasn\'t had a detective before.', tone: 'good', effects: { team: 5, hunger: 5 }, flag: 'fridge' } },
			{ id: 'bait', label: 'Leave a curry that could strip paint', cost: 12, outcome: { text: 'You label it "MILD". Now you wait.', tone: 'good', effects: { hunger: 5 }, flag: 'fridge' } },
			{ id: 'accept', label: 'It was a little dry', outcome: { text: 'You think about it for the rest of the afternoon. Mayonnaise, maybe.', tone: 'neutral', effects: { hunger: 5, focus: -5 } } }
		]
	},
	{
		id: 'fridge-2',
		title: 'The stakeout',
		text: 'You\'re behind the recycling bins with a view of the fridge. At the quietest time of the afternoon, the kitchen door opens. Soft shoes. A small torch. The fridge light comes on, and you see who it is. It\'s {voss}.',
		needs: 'fridge', once: true,
		from: 13,
		choices: [
			{ id: 'confront', label: 'Step out from behind the bins', odds: { base: 0.5, skill: 'charisma', perLevel: 0.06 },
				outcome: { text: '{voss:She|He|They}\'{voss:s|s|re} holding a spoon. "I\'m on a diet," {voss:she says|he says|they say} at last. "Everybody knows I\'m on a diet." You agree that this never happened. It never happens again, and your next review is written in a very warm tone.', tone: 'good', effects: { standing: 8 } },
				fail: { text: '"I was wondering when you\'d work it out," says {voss}, chewing. "Good. Initiative." Then {voss} hands you the empty tub to wash.', tone: 'neutral', effects: { standing: 2, focus: -5 } } },
			{ id: 'photo', label: 'Take a photo and leave quietly', outcome: { text: 'It\'s beautifully lit. You don\'t have to do anything with it. You just have to have it.', tone: 'good', effects: { find: 'voss' } } },
			{ id: 'label', label: 'From tomorrow, pack two lunches', cost: 15, outcome: { text: 'One is labelled with your name. One isn\'t labelled at all. Neither of you will ever speak of it. You\'ve never felt so secure in a job.', tone: 'good', effects: { standing: 6 }, flag: 'voss-lunch' } }
		]
	},

	// ── {basil} ──
	{
		id: 'basil-1',
		title: 'A toothbrush',
		text: 'There\'s a toothbrush in the sixth-floor bathroom. And a razor. And, folded over the radiator, a pair of pyjamas with ships on them. You think of {basil}, who\'s always here when you arrive, and always here when you leave.',
		once: true,
		choices: [
			{ id: 'quiet', label: 'Say nothing. Leave a towel.', outcome: { text: 'The next morning there\'s a towel on your chair, folded into a swan, and a key. It\'s to the supply cupboard. There\'s a camp bed in there, a lamp, and a very good radio.', tone: 'good', effects: { team: 5 }, flag: 'cupboard' } },
			{ id: 'ask', label: 'Ask {basil} about it', outcome: { text: '"I had a flat once," says {basil}. "The commute was dreadful." There\'s a key in your hand now. It\'s for the supply cupboard. "Two till three is quietest."', tone: 'good', effects: { taste: 'basil' }, flag: 'cupboard' } },
			{ id: 'hr', label: 'Tell {imogen}', outcome: { text: '{imogen} writes it down and smiles, the second one. Nothing happens to {basil}. Nothing ever happens to {basil}. But the floor hears who said it.', tone: 'bad', effects: { team: -14, standing: 1 } } }
		]
	},
	{
		id: 'basil-2',
		title: 'Between six and seven',
		text: 'You\'re in the lift with {basil}. Between the sixth and seventh floors, {basil} presses two buttons at once. The lift stops, and the doors open on a floor that isn\'t on the panel. "I thought you\'d like to see it," {basil:she says|he says|they say}.',
		needs: 'cupboard', once: true,
		choices: [
			{ id: 'look', label: 'Step out', outcome: { text: 'Rows of filing cabinets, a carpet from another century, and one lit desk. On it is everything the company has ever lost: umbrellas, plans, a trophy, three resignations nobody accepted. {basil} lets you take one folder. It\'s exactly the one you needed.', tone: 'good', effects: { project: 60, focus: 10 }, flag: 'sixandahalf', talk: '{user} says there is a hidden floor between the sixth and seventh in the office tower.' } },
			{ id: 'question', label: '"What do you do here, {basil}?"', outcome: { text: '"I keep it," says {basil}. You wait for the rest of the sentence. The doors close. Later there\'s an envelope in your drawer, with "for asking" written on it.', tone: 'good', effects: { payHours: 10, find: 'basil' }, flag: 'sixandahalf' } },
			{ id: 'down', label: 'Press G', outcome: { text: '"Very wise," says {basil}, and {basil:she seems|he seems|they seem} to mean it.', tone: 'neutral', effects: { focus: 5 } } }
		]
	},
	{
		id: 'basil-3',
		title: '{basil} is retiring',
		text: 'There\'s a card going round. {basil} is retiring, today, after thirty-one years. That can\'t be right, but nobody wants to be the one to ask. There\'s one box, and it\'s empty. "I never brought anything," {basil:she says|he says|they say}. "Come and have a look at my desk before I go. Somebody has to do it."',
		needs: 'sixandahalf', once: true,
		choices: [
			{ id: 'accept', label: 'Ask what it involves', outcome: { text: '{basil} tells you. It takes eleven minutes and it\'s much more important than you thought. You promise. Next Monday, {basil} is at {basil:her|his|their} desk as usual. "Retirement was dreadful," {basil:she says|he says|they say}. The envelope you were given is yours to keep.', tone: 'good', effects: { payHours: 25, standing: 5, team: 10 }, talk: '{user} was handed a mysterious colleague\'s duties at the office, and won\'t say what they are.' } },
			{ id: 'party', label: 'Throw {basil:her|him|them} a proper party', cost: 60, outcome: { text: 'Everyone comes, even the ninth floor. There\'s dancing. At midnight {basil} says, "Well, now I can\'t go," and hangs the hat back up. The whole building cheers.', tone: 'good', effects: { team: 30 }, talk: '{user} threw a colleague such a good retirement party that they refused to retire.' } }
		]
	}
];

export function getOfficeEvent(id: string): OfficeEvent | null {
	return OFFICE_EVENTS.find((e) => e.id === id) ?? null;
}

/**
 * Fill in who's who: `{who}` and `{user}`, and the staff. `{voss}` is what
 * people call them, `{voss:full}` their whole name, and `{voss:she|he|they}`
 * whichever of the three goes with them.
 */
export function fillOffice(text: string, names: { who?: string; user?: string; cast?: OfficeCast }): string {
	// A name as it is; "someone from the next desk" with a capital where it opens a sentence
	return text
		.replace(/(^|[.!?]["”]?\s+)\{who\}/g, (_, before: string) => before + capital(names.who ?? 'someone'))
		.replace(/\{who\}/g, () => names.who ?? 'someone')
		.replace(/\{user\}/g, () => names.user ?? '')
		.replace(/\{(\w+)(?::([^}]*))?\}/g, (whole, id: string, form?: string) => {
			const staff = getStaff(id);
			if (!staff) return whole;
			const person = names.cast?.[staff.id] ?? staff;
			if (!form) return person.short;
			if (form === 'full') return person.name;
			return form.split('|')[PRONOUNS.indexOf(person.they)];
		});
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
