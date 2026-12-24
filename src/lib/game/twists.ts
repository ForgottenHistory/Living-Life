/**
 * Plot twists: things that happen *to* you while you get on with your life. A
 * bag of cash that isn't yours, a break-in, a goose with a grudge. Each story
 * is authored here as a few steps; you pick what to do, and what you picked
 * can come back days later as the next step. Shared by client and server,
 * pure; `twistService` starts them, settles them and applies the effects.
 *
 * Texts may use `{who}` (the contact it's about, in stories with `who`),
 * `{user}` (you by name: only in `talk` and `tell`, which characters read) and
 * `{amount}` (the money that just changed hands). Story, step and choice ids
 * are stored: renaming a label is free, changing an id strands a running story.
 */
import type { Game } from '$lib/server/db/schema';
import { getHome } from './homes';
import { getLocation } from './city';
import { MINUTES_PER_DAY, phaseAt } from './clock';
import { jobFor } from './jobs';
import { skillLevel, type SkillId } from './skills';

// ── Tunables ──

/** Days into a life (or into having twists at all) before the first one. */
export const FIRST_TWIST_DAYS: readonly [number, number] = [0.5, 1.5];
/** Days from one story starting to the next. Follow-ups come on top. */
export const TWIST_GAP_DAYS: readonly [number, number] = [2, 4];
/** For how many days the people in your phone still talk about it. */
export const TWIST_TALK_DAYS = 7;
/** Experience for trying something that takes a skill, whether it works or not. */
export const TWIST_SKILL_XP = 15;
/** The odds of a try never go below or above these. */
export const TWIST_MIN_ODDS = 0.05;
export const TWIST_MAX_ODDS = 0.95;

// ── Shapes ──

/** What an outcome does to the life. Money lost never takes you below zero. */
export interface TwistEffects {
	money?: number;
	/** A share of the cash you have on you, lost (0.1 = a tenth). Savings are safe. */
	loseCashShare?: number;
	heat?: number;
	standing?: number;
	notoriety?: number;
	/** Work performance; nothing without a job. */
	performance?: number;
	hunger?: number;
	fatigue?: number;
	followers?: number;
	/** Relationship points with `{who}`. */
	points?: number;
}

export interface TwistOutcome {
	text: string;
	tone?: 'good' | 'bad' | 'neutral';
	effects?: TwistEffects;
	/** It isn't over: this step comes `days` later, with `chance` (always, if left out). */
	next?: { step: string; days: readonly [number, number]; chance?: number };
	/** What the people in your phone hear about it, for their scenarios. */
	talk?: string;
	/** `{who}` texts you about it: what happened, as the prompt is told it. */
	tell?: string;
}

export interface TwistChoice {
	id: string;
	label: string;
	/** Paid up front, whatever comes of it. You need to have it. */
	cost?: number;
	/** How long it takes; none if left out. */
	minutes?: number;
	/** It can go wrong: `base` odds, plus `perLevel` for each level of `skill`. */
	odds?: { base: number; skill?: SkillId; perLevel?: number };
	outcome: TwistOutcome;
	/** With `odds`: when it goes wrong. */
	fail?: TwistOutcome;
}

export interface TwistStep {
	title: string;
	text: string;
	/**
	 * Where you have to be for it to happen: your own home, the place you work,
	 * or out in the city. Leave it out only for what reaches you anywhere (a
	 * phone call, something in the paper).
	 */
	where?: 'home' | 'work' | 'out';
	/** Only at night. */
	night?: boolean;
	/** What has already happened by the time you read it. */
	effects?: TwistEffects;
	/** Hours you have to decide before `timeout`. */
	hours: number;
	choices: readonly TwistChoice[];
	/** What comes of doing nothing. */
	timeout: TwistOutcome;
}

export interface TwistStory {
	id: string;
	/** It's about someone in your phone, picked when it starts. */
	who?: boolean;
	/** Whether it fits this life. */
	when?: (game: Game) => boolean;
	/** The step it starts with. */
	first: string;
	steps: Record<string, TwistStep>;
}

// ── The stories ──

export const TWISTS: readonly TwistStory[] = [
	{
		id: 'bag',
		first: 'found',
		steps: {
			found: {
				title: 'The gym bag',
				text: "There's a gym bag under the bench next to you, and nobody near it. You nudge the zip open with one finger. Cash. Rolls and rolls of it, held with rubber bands. About $4,800.",
				where: 'out',
				hours: 3,
				choices: [
					{
						id: 'keep',
						label: 'Take it and walk away',
						outcome: {
							text: "You walk off with $4,800 on your shoulder and don't look back. Somebody, somewhere, is counting to ten.",
							tone: 'good',
							effects: { money: 4800 },
							next: { step: 'owner', days: [2, 4] }
						}
					},
					{
						id: 'hand-in',
						label: 'Hand it in at the precinct',
						minutes: 60,
						outcome: {
							text: 'The desk sergeant counts it twice, looks at you, and counts it again. Word of an honest person gets around.',
							tone: 'good',
							effects: { standing: 5 },
							next: { step: 'reward', days: [3, 5] },
							talk: '{user} found a bag with thousands in cash and handed it in to the police.'
						}
					},
					{
						id: 'leave',
						label: "You never saw it",
						outcome: { text: 'You zip it shut and find somewhere else to be. When you glance back, the bag is gone.', tone: 'neutral' }
					}
				],
				timeout: { text: 'You left the gym bag where it was. The next time you passed, it was gone.' }
			},
			owner: {
				title: 'The owner of the bag',
				text: 'A man in a very good coat falls into step beside you. He uses your full name. "You picked up something of ours. I\'m sure it was a mistake. $4,800, and we both forget it."',
				where: 'out',
				hours: 12,
				choices: [
					{
						id: 'pay',
						label: 'Give it all back',
						cost: 4800,
						outcome: { text: 'He weighs the envelope in his hand and doesn\'t count it. "See? Easy." You never learn his name.', tone: 'neutral', effects: { notoriety: 2 } }
					},
					{
						id: 'talk',
						label: 'Talk him into a finder\'s fee',
						odds: { base: 0.25, skill: 'charisma', perLevel: 0.07 },
						outcome: {
							text: 'He stares at you, then laughs so hard he has to stop walking. "Keep it. You\'ve got a mouth on you. We might call." The money is yours.',
							tone: 'good',
							effects: { notoriety: 6 }
						},
						fail: {
							text: "He doesn't laugh. Two others you hadn't noticed walk you round a corner, take what you have on you, up to the last note of it, and leave you sitting against a wall.",
							tone: 'bad',
							effects: { money: -4800, fatigue: 25, notoriety: 3 },
							talk: '{user} was roughed up in the street by people nobody wants to name.'
						}
					},
					{
						id: 'work',
						label: 'Offer to work it off',
						minutes: 240,
						outcome: {
							text: "Four hours in the back of a van, moving crates you don't ask about. At the end he shakes your hand. You keep the money, and the police now have a blurry photo of you.",
							tone: 'neutral',
							effects: { heat: 25, notoriety: 8 }
						}
					},
					{
						id: 'run',
						label: 'Run',
						odds: { base: 0.3, skill: 'fitness', perLevel: 0.06 },
						outcome: { text: 'Over a wall, through a kitchen, out the other side. You lost him. For now.', tone: 'good', effects: { fatigue: 10 }, next: { step: 'door', days: [2, 4] } },
						fail: {
							text: 'You make it about forty metres. They take what you have on you and one of your shoes.',
							tone: 'bad',
							effects: { money: -4800, fatigue: 25 },
							talk: '{user} was chased down and robbed in the street.'
						}
					}
				],
				timeout: {
					text: 'You ignored the man in the good coat. His friends found you, and helped themselves to what you had on you.',
					tone: 'bad',
					effects: { money: -4800, fatigue: 20 }
				}
			},
			door: {
				title: 'They found your door',
				text: "Three slow knocks. Through the peephole: the good coat, and two men holding nothing, in a way that makes you look at their hands. \"$4,800,\" he says to the door. \"Plus a thousand for the jogging.\"",
				where: 'home',
				hours: 4,
				choices: [
					{ id: 'pay', label: 'Open up and pay', cost: 5800, outcome: { text: '"Pleasure," he says. They even close the door behind them.', tone: 'neutral' } },
					{
						id: 'police',
						label: 'Call the police',
						odds: { base: 0.6 },
						outcome: {
							text: 'Blue lights fill the stairwell. It turns out the good coat has been wanted for years. You leave out the part about the bag.',
							tone: 'good',
							effects: { standing: 4 },
							talk: 'the police arrested a gang boss right outside {user}\'s door.'
						},
						fail: {
							text: "They're gone when the police arrive, and an officer starts asking where you got the money. It costs you a long night and a lawyer.",
							tone: 'bad',
							effects: { money: -1500, heat: 20 }
						}
					},
					{
						id: 'window',
						label: 'Out of the window',
						odds: { base: 0.3, skill: 'fitness', perLevel: 0.06 },
						outcome: { text: 'Down the drainpipe and away over the roofs. By morning the street says he\'s been picked up for something else entirely. You\'re free, and richer.', tone: 'good', effects: { fatigue: 15 } },
						fail: { text: 'The drainpipe comes with you. They are waiting at the bottom, very politely, and take everything they came for.', tone: 'bad', effects: { money: -5800, fatigue: 30 } }
					}
				],
				timeout: { text: 'You sat in the dark and hoped. They came in anyway, and took what they were owed.', tone: 'bad', effects: { money: -5800 } }
			},
			reward: {
				title: 'About that bag',
				text: "The precinct calls. Nobody claimed the gym bag, or nobody who wanted to say so out loud. There's a finder's reward with your name on it.",
				hours: 48,
				choices: [
					{ id: 'take', label: 'Take the reward', outcome: { text: 'An envelope, a handshake, and a photo for the noticeboard. {amount}, all of it clean.', tone: 'good', effects: { money: 900 } } },
					{
						id: 'donate',
						label: 'Give it to the shelter',
						outcome: {
							text: 'You sign the reward straight over to the shelter. By the evening the whole neighbourhood knows.',
							tone: 'good',
							effects: { standing: 7 },
							talk: '{user} gave a police reward away to the homeless shelter.'
						}
					}
				],
				timeout: { text: 'You never called the precinct back about the reward. It went into the coffee fund.' }
			}
		}
	},
	{
		id: 'break-in',
		first: 'door',
		when: (g) => getHome(g.homeId) !== null && g.money >= 100,
		steps: {
			door: {
				title: 'The door is open',
				text: "You didn't leave the door like that. Drawers pulled out, mattress flipped, a muddy footprint on your pillow for no reason at all. {amount} in cash is gone. They also ate your yoghurt.",
				where: 'home',
				effects: { loseCashShare: 0.15 },
				hours: 10,
				choices: [
					{
						id: 'police',
						label: 'Report it',
						minutes: 60,
						outcome: {
							text: 'An officer photographs the yoghurt pot with real sorrow. "We\'ll be in touch."',
							next: { step: 'suspect', days: [2, 3] },
							talk: "{user}'s place was broken into."
						}
					},
					{
						id: 'track',
						label: 'Follow the muddy footprints',
						minutes: 90,
						odds: { base: 0.25, skill: 'logic', perLevel: 0.07 },
						outcome: { text: "The mud is park mud, the boots have a split heel, and the kid behind the bandstand has yoghurt on his sleeve.", next: { step: 'kid', days: [0, 0] } },
						fail: { text: 'The trail ends at a duck. The duck has nothing to say.', tone: 'bad', talk: "{user}'s place was broken into, and {user} tried to solve it alone." }
					},
					{
						id: 'locks',
						label: 'Just fit better locks',
						cost: 120,
						outcome: { text: "New locks, new chain, new yoghurt. It's only money.", talk: "{user}'s place was broken into." }
					}
				],
				timeout: { text: 'You tidied up after the break-in and told nobody.' }
			},
			suspect: {
				title: 'They caught someone',
				text: 'The precinct has a kid in an interview room, nineteen at most, wearing boots with a split heel. He asked them to tell you the yoghurt was great. They need to know if you want to press charges.',
				hours: 36,
				choices: [
					{ id: 'charge', label: 'Press charges', outcome: { text: 'You sign the form. Most of your money comes back in an evidence bag.', effects: { money: 200, standing: 1 } } },
					{ id: 'talk', label: 'Go and talk to him', minutes: 60, outcome: { text: 'You sit down across from him. He looks about twelve.', next: { step: 'kid', days: [0, 0] } } },
					{ id: 'drop', label: 'Let him go', outcome: { text: "They let him out the back. You'll probably never hear from him.", next: { step: 'thanks', days: [4, 7] }, effects: { standing: 2 } } }
				],
				timeout: { text: 'You never answered the precinct. The kid was let go.' }
			},
			kid: {
				title: 'The yoghurt thief',
				text: "Up close he's all elbows. He doesn't run. \"I was hungry,\" he says. \"The money was just there. I've got most of it.\"",
				hours: 6,
				choices: [
					{ id: 'take', label: 'Take back what he has', outcome: { text: 'He counts it into your hand, coins and all, and says sorry to your shoes.', tone: 'good', effects: { money: 220 } } },
					{
						id: 'feed',
						label: 'Buy him dinner and call it even',
						cost: 40,
						minutes: 60,
						outcome: {
							text: 'He eats like someone filling a suitcase. By dessert he is telling you how easy your lock was.',
							tone: 'good',
							effects: { hunger: -40, standing: 3 },
							next: { step: 'thanks', days: [4, 7] },
							talk: '{user} was burgled, found the thief, and bought him dinner.'
						}
					},
					{ id: 'scare', label: 'Frighten him properly', outcome: { text: "You say a few things you got from films. He'll never steal again, or never from you. He tells everyone about it.", effects: { notoriety: 6, money: 220 } } }
				],
				timeout: { text: 'While you were making up your mind about the yoghurt thief, he slipped away.' }
			},
			thanks: {
				title: 'A parcel, no stamp',
				text: "On your doormat: a parcel in newspaper. Inside, a six-pack of yoghurt, a job slip from the docks with a first week's pay stamped on it, and an envelope. \"For the lock,\" it says.",
				where: 'home',
				hours: 48,
				choices: [
					{ id: 'keep', label: 'Keep it', outcome: { text: '{amount}, and the yoghurt is the good kind.', tone: 'good', effects: { money: 350, hunger: -20 } } },
					{ id: 'return', label: 'Send the money back to him', outcome: { text: 'You keep the yoghurt and send back the rest. A week later someone has mended the light on your stairs.', tone: 'good', effects: { standing: 4, hunger: -20 } } }
				],
				timeout: { text: 'You left the parcel on the mat too long. Something got at the yoghurt.' }
			}
		}
	},
	{
		id: 'goose',
		first: 'hiss',
		steps: {
			hiss: {
				title: 'The goose',
				text: 'A goose is standing in your way. You step left. It steps left. It looks at you the way people look at someone who owes them money.',
				where: 'out',
				hours: 2,
				choices: [
					{ id: 'feed', label: 'Offer it something to eat', cost: 5, outcome: { text: 'It eats out of your hand, then bites the hand. That seems to be a yes.', next: { step: 'follow', days: [1, 3] } } },
					{
						id: 'fight',
						label: 'Stand your ground',
						odds: { base: 0.3, skill: 'fitness', perLevel: 0.05 },
						outcome: { text: 'You spread your arms and hiss back. A long silence. The goose lowers its head. People clap.', tone: 'good', effects: { standing: 1 }, next: { step: 'follow', days: [1, 3] }, talk: '{user} faced down a goose in public and won.' },
						fail: { text: 'You lose. You lose badly. There is a video.', tone: 'bad', effects: { fatigue: 12, followers: 40 }, next: { step: 'revenge', days: [1, 3] }, talk: '{user} was beaten up by a goose, and there is a video.' }
					},
					{ id: 'around', label: 'Go the long way round', minutes: 20, outcome: { text: 'You take the long way. Behind you, something with flat feet starts walking.', next: { step: 'revenge', days: [1, 3] } } }
				],
				timeout: { text: 'You waited for the goose to move. It took a while. It enjoyed it.', next: { step: 'revenge', days: [1, 3] } }
			},
			revenge: {
				title: 'It knows where you go',
				text: "The goose again. A different street, the same eyes. It has your lunch money in its beak. You have no idea how, and {amount} is a lot for a goose.",
				where: 'out',
				effects: { money: -20 },
				hours: 2,
				choices: [
					{ id: 'bribe', label: 'Buy peace with a whole loaf', cost: 8, outcome: { text: 'The goose thinks about it, takes the loaf, and nods. You are fairly sure it nodded.', next: { step: 'follow', days: [1, 3] } } },
					{
						id: 'reason',
						label: 'Reason with it',
						odds: { base: 0.15, skill: 'charisma', perLevel: 0.08 },
						outcome: { text: 'You kneel down and talk it through, person to goose. It drops the money at your feet. A child asks if you are a wizard.', tone: 'good', effects: { money: 20 }, next: { step: 'follow', days: [1, 3] }, talk: '{user} was seen kneeling in the street, negotiating with a goose.' },
						fail: { text: 'It hears you out, then bites you on the knee.', tone: 'bad', effects: { fatigue: 8 } }
					},
					{ id: 'give-up', label: 'Let it have the money', outcome: { text: "You let it go. It's a goose with twenty dollars now. That's somebody else's problem." } }
				],
				timeout: { text: 'The goose left with your money, taking its time.' }
			},
			follow: {
				title: 'You have a goose now',
				text: "It's walking beside you. It has been for a while. When a man with a clipboard tried to stop you, it dealt with him. People are taking pictures.",
				where: 'out',
				hours: 4,
				choices: [
					{
						id: 'pose',
						label: 'Put it on Lens',
						outcome: { text: 'You, the goose, matching expressions. It goes everywhere. You are the goose person now.', tone: 'good', effects: { followers: 350 }, next: { step: 'mugger', days: [2, 5] }, talk: '{user} goes around with a goose that follows them everywhere, and is famous for it.' }
					},
					{ id: 'accept', label: 'Just walk with it', minutes: 30, outcome: { text: 'You walk a while together, not saying much. It turns out to be exactly what you needed.', tone: 'good', effects: { fatigue: -20 }, next: { step: 'mugger', days: [2, 5] }, talk: 'a goose has started following {user} around, and {user} seems fine with it.' } },
					{ id: 'park', label: 'Take it back to the pond', minutes: 40, outcome: { text: 'It floats out to the middle and looks back once. You are not crying, it is windy.', effects: { standing: 1 } } }
				],
				timeout: { text: 'The goose got bored of you and left.' }
			},
			mugger: {
				title: 'Wallet. Now.',
				text: 'A man steps out of a doorway with one hand in his jacket. "Wallet. Now." Behind him, in the dark, you see a long white neck rising.',
				where: 'out',
				night: true,
				hours: 2,
				choices: [
					{ id: 'nod', label: 'Nod to the goose', outcome: { text: 'You will never speak of what you saw. He left his own wallet behind: {amount}. The goose is wiping its feet.', tone: 'good', effects: { money: 260, notoriety: 4 }, talk: 'a mugger went for {user}, and {user}\'s goose put him in hospital.' } },
					{ id: 'warn', label: 'Warn him about the goose', outcome: { text: '"The what?" he says, and turns round. He is a fast runner. Later he sends a card.', tone: 'good', effects: { standing: 3 } } }
				],
				timeout: { text: "You stood there. The goose didn't. It's handled." }
			}
		}
	},
	{
		id: 'aunt',
		first: 'letter',
		steps: {
			letter: {
				title: 'Great-Aunt Odile',
				text: "A lawyer on the phone, very sorry for your loss. Great-Aunt Odile has died. You have never heard of a Great-Aunt Odile. She has left you everything: one parrot, and a note that says \"He knows.\"",
				hours: 24,
				choices: [
					{ id: 'accept', label: 'Take the parrot', minutes: 45, outcome: { text: 'His name is Admiral. He looks you over and says, "You\'ll do." Then he says seven numbers.', next: { step: 'numbers', days: [1, 2] }, talk: '{user} inherited a talking parrot called Admiral from an aunt nobody had heard of.' } },
					{ id: 'sell', label: 'Have him sold', outcome: { text: 'A collector pays {amount} on the spot, no questions. He seemed in a hurry.', tone: 'neutral', effects: { money: 300 }, next: { step: 'missed', days: [3, 5] } } },
					{ id: 'refuse', label: 'Turn it all down', outcome: { text: '"A pity," says the lawyer. In the background, something screams a phone number.' } }
				],
				timeout: { text: "You never called the lawyer back. Great-Aunt Odile's parrot went to someone else." }
			},
			missed: {
				title: 'The collector is in the paper',
				text: 'Page four: "Collector finds fortune in dead woman\'s storage locker. \'The bird told me,\' he says." There is a photo. Admiral is wearing a tiny hat.',
				hours: 24,
				choices: [
					{
						id: 'sue',
						label: 'Demand your share',
						minutes: 60,
						odds: { base: 0.2, skill: 'charisma', perLevel: 0.07 },
						outcome: { text: 'You are very calm and mention the lawyer a lot. He writes you a cheque for {amount} to make you go away.', tone: 'good', effects: { money: 1500 } },
						fail: { text: 'He shows you the receipt you signed. Admiral says, "Shame."', tone: 'bad' }
					},
					{ id: 'laugh', label: 'Laugh about it', outcome: { text: "It's a good story, and you tell it well.", talk: '{user} sold a parrot for next to nothing, and it led the buyer to a fortune.', effects: { standing: 1 } } }
				],
				timeout: { text: 'You read about the parrot, folded the paper, and got on with your day.' }
			},
			numbers: {
				title: 'He knows',
				text: 'Admiral has been saying the same thing since four in the morning. "Locker nineteen. Left, left, right. Don\'t tell Gerald." There are storage lockers by the station.',
				where: 'home',
				hours: 48,
				choices: [
					{
						id: 'crack',
						label: 'Work out the combination',
						minutes: 90,
						odds: { base: 0.3, skill: 'logic', perLevel: 0.07 },
						outcome: { text: "Click. Inside: a fur coat, a flare gun, forty years of love letters, and {amount} in a biscuit tin.", tone: 'good', effects: { money: 3200 }, next: { step: 'gerald', days: [2, 4] }, talk: "{user}'s parrot gave them the combination to a dead aunt's secret locker." },
						fail: { text: 'You try for an hour and a half, until a guard asks you to leave. Admiral has not stopped laughing.', tone: 'bad', next: { step: 'gerald', days: [2, 4] } }
					},
					{ id: 'bolt', label: 'Hire someone with bolt cutters', cost: 400, minutes: 30, outcome: { text: 'It takes them nine seconds. Inside: a fur coat, a flare gun, forty years of love letters, and {amount} in a biscuit tin.', tone: 'good', effects: { money: 3200, heat: 5 }, next: { step: 'gerald', days: [2, 4] } } },
					{ id: 'cover', label: 'Put a cloth over the cage', outcome: { text: 'Silence at last. Then, muffled: "Coward."' } }
				],
				timeout: { text: 'Admiral stopped saying the numbers. Whatever was in locker nineteen is still there.' }
			},
			gerald: {
				title: 'Gerald',
				text: 'A very old man is at your door with his hat in his hands. "I\'m Gerald," he says. "Odile and I were going to run away together, in 1974. I only ever wanted the letters." From inside the flat: "DON\'T TELL GERALD."',
				where: 'home',
				hours: 12,
				choices: [
					{ id: 'give', label: 'Give him the letters, and the bird', outcome: { text: 'He reads the first one standing on your doormat. Before he goes he presses something into your hand: her ring. "She\'d have liked you." It\'s worth {amount}, and you think about keeping it.', tone: 'good', effects: { money: 1200, standing: 4 }, talk: "{user} gave an old man the love letters his sweetheart had kept hidden for fifty years." } },
					{ id: 'tea', label: 'Ask him in and hear the story', minutes: 120, outcome: { text: 'It has a stolen boat in it, and a bishop. When he leaves, Admiral says, very quietly, "Bye, Gerald."', tone: 'good', effects: { fatigue: -15, standing: 3 } } },
					{ id: 'charge', label: 'Name a price', outcome: { text: 'He pays {amount} for his own love letters, in small notes. Admiral stops talking to you.', effects: { money: 500, standing: -5 }, talk: '{user} made an old man pay for his own love letters.' } }
				],
				timeout: { text: 'Gerald stood outside for a long time. Then he went home.', tone: 'bad' }
			}
		}
	},
	{
		id: 'double',
		first: 'tab',
		steps: {
			tab: {
				title: 'You again',
				text: '"Back already?" says someone you have never seen, not smiling. Last night, it seems, you ran up a $180 tab, sang, and left through a window. You were not here last night.',
				where: 'out',
				hours: 4,
				choices: [
					{ id: 'pay', label: 'Pay it to keep the peace', cost: 180, outcome: { text: '"And the window?" You leave before you find out what a window costs.', next: { step: 'mirror', days: [2, 3] } } },
					{
						id: 'explain',
						label: "Explain that it wasn't you",
						odds: { base: 0.3, skill: 'charisma', perLevel: 0.07 },
						outcome: { text: 'You talk, they squint. "Your nose is different," they decide. "His was meaner."', tone: 'good', next: { step: 'mirror', days: [2, 3] } },
						fail: { text: '"That\'s what you said last night." People are looking.', tone: 'bad', effects: { standing: -3 }, next: { step: 'mirror', days: [2, 3] }, talk: '{user} got drunk, ran out on a big tab and left through a window. {user} says it was somebody else.' }
					},
					{ id: 'sing', label: 'Finish the song', minutes: 30, odds: { base: 0.3, skill: 'creativity', perLevel: 0.07 }, outcome: { text: "You don't know which song, so you pick one. By the end the whole room is singing, and the tab is forgotten.", tone: 'good', effects: { standing: 4 }, next: { step: 'mirror', days: [2, 3] } }, fail: { text: 'It was not that song. They add ten dollars for the singing.', tone: 'bad', effects: { money: -190 }, next: { step: 'mirror', days: [2, 3] } } }
				],
				timeout: { text: "You walked out on a tab that wasn't yours. Now it looks like it was.", tone: 'bad', effects: { standing: -3 }, next: { step: 'mirror', days: [2, 3] } }
			},
			mirror: {
				title: 'Face to face',
				text: "Across the street, somebody with your face is eating a hot dog. Your coat, your walk, your haircut from two months ago. They see you. They wave.",
				where: 'out',
				hours: 3,
				choices: [
					{ id: 'team', label: 'Suggest a partnership', outcome: { text: '"I was hoping you\'d say that," they say, in your voice. "Everyone needs to be in two places sometimes."', next: { step: 'alibi', days: [2, 4] } } },
					{
						id: 'chase',
						label: 'Chase them',
						odds: { base: 0.3, skill: 'fitness', perLevel: 0.06 },
						outcome: { text: "You bring yourself down outside a bakery. They hand over {amount} for your trouble and swear to grow a beard.", tone: 'good', effects: { money: 400, fatigue: 10 }, talk: '{user} was seen in the street tackling someone who looked exactly like them.' },
						fail: { text: 'They know every move you make before you make it. You are outrun by yourself.', tone: 'bad', effects: { fatigue: 15 }, next: { step: 'alibi', days: [2, 4] } }
					},
					{ id: 'report', label: 'Report them for being you', minutes: 60, outcome: { text: 'The officer looks at the sketch, then at you, for a long time. "Funny," the officer says. "We\'ve been looking for that face."', tone: 'bad', effects: { heat: 12 } } }
				],
				timeout: { text: 'Your double finished the hot dog and got on a bus. You never got a name.' }
			},
			alibi: {
				title: 'A favour between yous',
				text: 'A note in your own handwriting: "Need you to be me tonight. Fancy dinner, rich uncle, just nod. Half of what he gives me is yours. PS: he thinks I\'m a doctor."',
				hours: 12,
				choices: [
					{
						id: 'go',
						label: 'Go and be them being you',
						minutes: 180,
						odds: { base: 0.3, skill: 'charisma', perLevel: 0.07 },
						outcome: { text: 'You nod, you frown at the right moments, you take a pulse. Uncle writes a cheque before the cheese. Your half is {amount}.', tone: 'good', effects: { money: 1400, hunger: -60 } },
						fail: { text: 'Then somebody at the next table starts choking and everyone looks at the doctor. (They were fine. Your reputation was not.)', tone: 'bad', effects: { standing: -5, hunger: -30 }, talk: '{user} was caught pretending to be a doctor at a fancy dinner.' }
					},
					{ id: 'uncle', label: 'Tell the uncle everything', minutes: 60, outcome: { text: 'He is quiet for a while. "The honest one," he says, and gives you {amount} and the wine.', tone: 'good', effects: { money: 600, standing: 2 } } },
					{ id: 'ignore', label: 'Leave yourself hanging', outcome: { text: 'You stay in. Somewhere across town, you are very annoyed with you.' } }
				],
				timeout: { text: "You never turned up to be your double. You haven't seen yourself since." }
			}
		}
	},
	{
		id: 'cult',
		first: 'dinner',
		steps: {
			dinner: {
				title: 'The Bright Morning',
				text: 'Two people in matching yellow jumpers, with the calmest eyes you have ever seen. They are having a dinner tonight. It\'s free. "Everyone is somebody\'s sunrise," one says, and gives you a flyer with no address, only a smile.',
				where: 'out',
				hours: 6,
				choices: [
					{ id: 'go', label: "It's free dinner", minutes: 120, outcome: { text: 'The lentils are incredible. Everyone hugs for slightly too long. They give you a jumper, and it fits.', effects: { hunger: -80 }, next: { step: 'tithe', days: [2, 3] }, talk: '{user} went to dinner with The Bright Morning, those people in yellow jumpers.' } },
					{ id: 'no', label: 'No thank you', outcome: { text: '"You will," they say, very kindly.' } }
				],
				timeout: { text: 'You kept walking. The yellow jumpers smiled after you.' }
			},
			tithe: {
				title: 'A small gift to the dawn',
				text: 'The yellow jumpers are back. They have learned your birthday, and your favourite soup. All that stands between you and Second Light is a gift of $500. There are forty of them outside, humming.',
				where: 'home',
				hours: 12,
				choices: [
					{ id: 'pay', label: 'Reach Second Light', cost: 500, outcome: { text: "There's a ceremony with a gong. You are now a Second Light. You have a slightly longer jumper, and a meeting about the parking.", next: { step: 'vote', days: [2, 4] }, talk: '{user} has joined The Bright Morning, wears the yellow jumper, and has given them money.' } },
					{
						id: 'preach',
						label: 'Preach back at them',
						odds: { base: 0.15, skill: 'charisma', perLevel: 0.09 },
						outcome: { text: 'You improvise something about soup being the first sunrise. The humming stops. Somebody weeps. "They\'re Fourth Light," a voice whispers.', tone: 'good', next: { step: 'vote', days: [2, 4] }, talk: '{user} gave a sermon about soup, and The Bright Morning now treat them as a prophet.' },
						fail: { text: 'You lose the thread halfway. They hug you for eleven minutes.', tone: 'bad', effects: { fatigue: 10 } }
					},
					{ id: 'quit', label: 'Give the jumper back', outcome: { text: 'They take it with two hands, like a folded flag. You miss the lentils already.' } }
				],
				timeout: { text: 'You hid behind the sofa until the humming stopped.' }
			},
			vote: {
				title: 'The Founder has left',
				text: 'The Founder of The Bright Morning has gone to Portugal with the dental fund. Forty people in yellow jumpers are looking at you. Someone is holding out the big hat.',
				where: 'out',
				hours: 12,
				choices: [
					{ id: 'lead', label: 'Put on the hat', minutes: 120, outcome: { text: 'Your first act is a donation drive. {amount} by the evening. Your second act is to ask who does the books. Nobody does. Oh no.', effects: { money: 2600, notoriety: 8, standing: -6, heat: 15 }, tone: 'good', next: { step: 'books', days: [3, 5] }, talk: '{user} is the new leader of The Bright Morning, the yellow jumper cult. There is a hat.' } },
					{ id: 'cafe', label: 'Turn it into a soup kitchen', minutes: 180, outcome: { text: "Forty people who'd do anything for you, and incredible lentils. By nightfall there's a queue round the block, and it's the nicest place in the city.", tone: 'good', effects: { standing: 10, hunger: -60 }, talk: '{user} turned a cult into a soup kitchen.' } },
					{ id: 'free', label: 'Tell them all to go home', outcome: { text: 'There is a long pause. "We can just... go home?" says a man who has been a Third Light for nine years.', tone: 'good', effects: { standing: 4 }, talk: '{user} broke up The Bright Morning by telling everyone they could go home.' } }
				],
				timeout: { text: 'You didn\'t show up. A man called Keith put on the hat.' }
			},
			books: {
				title: 'A visit from the tax office',
				text: "She has a grey suit, a grey folder, and the only other calm eyes you've seen this month. \"You're the one with the hat,\" she says. \"Let's talk about the donations.\"",
				where: 'home',
				hours: 24,
				choices: [
					{ id: 'pay', label: 'Pay what is owed', cost: 1500, outcome: { text: 'She stamps something. "Between us," she says, "the lentils really are incredible."' } },
					{
						id: 'books',
						label: 'Show her some very creative books',
						odds: { base: 0.15, skill: 'logic', perLevel: 0.08 },
						outcome: { text: 'She reads your spreadsheet for an hour. At the end she asks if you are looking for work.', tone: 'good', effects: { notoriety: 3 } },
						fail: { text: 'She finds the tab called "real numbers".', tone: 'bad', effects: { money: -3000, heat: 20, standing: -4 }, talk: 'the tax office came down hard on {user} over the money from The Bright Morning.' }
					}
				],
				timeout: { text: "You avoided the tax office. The tax office doesn't mind. It adds interest.", tone: 'bad', effects: { money: -2500, heat: 10 } }
			}
		}
	},
	{
		id: 'blackmail',
		first: 'envelope',
		when: (g) => g.shadyJobs > 0 || g.casinoNet <= -500 || g.criminalRecord > 0,
		steps: {
			envelope: {
				title: 'An envelope with no name',
				text: 'Photos. You, late at night, in places you would rather not explain. On the back of the last one, in green ink: "$600 or everybody sees them. I am not a bad person."',
				where: 'home',
				hours: 24,
				choices: [
					{ id: 'pay', label: 'Pay up', cost: 600, outcome: { text: 'You leave the money where the note says. The next morning: a thank you card, in green ink.', next: { step: 'more', days: [3, 5] } } },
					{
						id: 'trace',
						label: 'Find out who uses green ink',
						minutes: 120,
						odds: { base: 0.3, skill: 'logic', perLevel: 0.07 },
						outcome: { text: 'The stamp, the smudge, the smell of cat. It is the man from downstairs, the one who always holds the door.', tone: 'good', next: { step: 'neighbour', days: [0, 1] } },
						fail: { text: 'You accuse a stationery shop. It goes badly.', tone: 'bad', effects: { standing: -2 }, next: { step: 'more', days: [2, 3] } }
					},
					{ id: 'publish', label: 'Post them yourself', outcome: { text: 'You put them all on Lens with captions. It takes the wind out of it completely, and the lighting is good.', effects: { followers: 200, notoriety: 6, standing: -3 }, tone: 'good', talk: '{user} was being blackmailed with photos of their nights out, and posted them all themselves.' } }
				],
				timeout: { text: 'You ignored the envelope. The photos are up all over town.', tone: 'bad', effects: { standing: -7, notoriety: 5 }, talk: 'embarrassing photos of {user} in shady places late at night went up all over town.' }
			},
			more: {
				title: 'Green ink, again',
				text: '"$900 this time. I am so sorry about this. The roof."',
				where: 'home',
				hours: 24,
				choices: [
					{ id: 'pay', label: 'Pay it', cost: 900, outcome: { text: 'You pay. The negatives come by return post, with a drawing of a finished roof.' } },
					{
						id: 'stake',
						label: 'Watch the drop and see who comes',
						minutes: 180,
						odds: { base: 0.55, skill: 'logic', perLevel: 0.05 },
						outcome: { text: 'Two hours behind a hedge, and then: slippers. It is the man from downstairs, the one who always holds the door.', tone: 'good', next: { step: 'neighbour', days: [0, 1] } },
						fail: { text: 'You fall asleep behind the hedge. When you wake up there is a blanket over you. Green.', effects: { fatigue: -10 }, tone: 'neutral' }
					},
					{ id: 'refuse', label: 'Write "no" and post it back', outcome: { text: 'The photos go up all over town. Under one of them, in green: "sorry".', tone: 'bad', effects: { standing: -6, notoriety: 5 }, talk: 'embarrassing photos of {user} in shady places late at night went up all over town.' } }
				],
				timeout: { text: 'You never answered the green ink. The photos are up all over town.', tone: 'bad', effects: { standing: -6, notoriety: 5 } }
			},
			neighbour: {
				title: 'The man from downstairs',
				text: 'He opens the door, sees the envelope in your hand, and sits down on the stairs. "It\'s the roof," he says. "And the cat needs an operation. You always looked like you were doing so well."',
				where: 'home',
				hours: 12,
				choices: [
					{ id: 'help', label: 'Pay for the cat', cost: 300, outcome: { text: 'He burns the photos in the sink and cries a bit. From now on there is soup outside your door whenever you look tired.', tone: 'good', effects: { standing: 4, hunger: -40 }, talk: '{user} found out who was blackmailing them, and paid for the blackmailer\'s sick cat.' } },
					{ id: 'back', label: 'Make him pay for it', outcome: { text: 'There is {amount} in a teapot. You take it, and the photos too.', effects: { money: 450 } } },
					{ id: 'hire', label: 'Admire the camera work, and use it', outcome: { text: 'It really is good work. You sell his next set to somebody else, about somebody else. {amount}, and you both feel awful.', effects: { money: 1100, notoriety: 7, heat: 8 } } }
				],
				timeout: { text: 'You never did knock on that door. The man from downstairs has stopped holding it for you.' }
			}
		}
	},
	{
		id: 'bail',
		who: true,
		first: 'call',
		steps: {
			call: {
				title: '{who} is at the precinct',
				text: 'An unknown number. It\'s {who}, talking low. "I can\'t explain on the phone. I\'m at the precinct. It\'s $350 to get me out. Please don\'t tell anyone."',
				hours: 5,
				choices: [
					{
						id: 'pay',
						label: 'Pay and pick them up',
						cost: 350,
						minutes: 60,
						outcome: {
							text: '{who} comes out blinking, and holds on to your sleeve all the way down the steps. "Mix-up," they say. "I\'ll tell you one day."',
							tone: 'good',
							effects: { points: 25 },
							tell: '{who} was held at Central Precinct over a mix-up they would rather not talk about. {user} came straight away, paid the $350 to get them out, and walked them down the steps. They are home now.',
							next: { step: 'repaid', days: [3, 6], chance: 0.8 }
						}
					},
					{
						id: 'talk',
						label: 'Talk the desk sergeant round',
						minutes: 90,
						odds: { base: 0.25, skill: 'charisma', perLevel: 0.07 },
						outcome: {
							text: 'You find out the sergeant\'s daughter plays the tuba. Twenty minutes later {who} is out, for nothing.',
							tone: 'good',
							effects: { points: 30 },
							tell: '{who} was held at Central Precinct over a mix-up they would rather not talk about. {user} came down and somehow talked the desk sergeant into letting them go for free.'
						},
						fail: {
							text: 'The sergeant does not have a daughter. {who} spends the night in the cells, but saw you try.',
							tone: 'bad',
							effects: { points: 6 },
							tell: '{who} was held overnight at Central Precinct over a mix-up they would rather not talk about. {user} came down and tried to talk them out of there, and failed completely, but did try.'
						}
					},
					{
						id: 'no',
						label: "Say you can't",
						outcome: {
							text: '"Right," says {who}. "No. Okay." The line goes dead.',
							tone: 'bad',
							effects: { points: -14 },
							tell: '{who} called {user} from Central Precinct, held over a mix-up they would rather not talk about, and asked for $350 to get out. {user} said no, and {who} spent the night in a cell.'
						}
					}
				],
				timeout: {
					text: '{who} waited at the precinct for you all night.',
					tone: 'bad',
					effects: { points: -18 },
					tell: '{who} called {user} from Central Precinct, held over a mix-up they would rather not talk about, and asked for $350 to get out. {user} never came and never said why, and {who} spent the night in a cell.'
				}
			},
			repaid: {
				title: 'An envelope from {who}',
				text: 'Your $350, in an envelope with your name on it, and a bit extra. "For coming," it says.',
				where: 'home',
				hours: 48,
				choices: [
					{ id: 'take', label: 'Take it', outcome: { text: '{amount}. You\'re even, more or less.', tone: 'good', effects: { money: 400 } } },
					{ id: 'refuse', label: 'Put it back in their pocket', outcome: { text: 'You slip it back to {who} without a word. They find it later.', tone: 'good', effects: { points: 12 }, tell: '{who} had paid {user} back the $350 bail money and a bit extra, and has just found the envelope back in their own coat pocket: {user} would not take it.' } }
				],
				timeout: { text: "You forgot about {who}'s envelope, and then you couldn't find it." }
			}
		}
	},
	{
		id: 'trouble',
		who: true,
		first: 'street',
		steps: {
			street: {
				title: '{who}, across the street',
				text: "You spot {who} on the other side of the road. A big man has hold of their bag and isn't letting go, and he is shouting. People are walking round them. {who} hasn't seen you.",
				where: 'out',
				hours: 1,
				choices: [
					{
						id: 'fight',
						label: 'Get between them',
						odds: { base: 0.35, skill: 'fitness', perLevel: 0.06 },
						outcome: { text: 'You put yourself in the way and don\'t move. He looks at you, does some sums, and lets go.', tone: 'good', effects: { points: 22, standing: 2 }, next: { step: 'brother', days: [2, 4] }, tell: 'A big man grabbed {who}\'s bag in the street and would not let go. {user} came out of nowhere, got between them, and the man backed off.' },
						fail: { text: 'You wake up looking at the sky. {who} is holding your head. The man has gone, and so has the bag.', tone: 'bad', effects: { points: 18, fatigue: 30 }, tell: 'A big man grabbed {who}\'s bag in the street. {user} came out of nowhere, got between them, and was knocked flat. The bag is gone, and {who} sat with them until they could stand.' }
					},
					{
						id: 'talk',
						label: 'Greet him like an old friend',
						odds: { base: 0.3, skill: 'charisma', perLevel: 0.07 },
						outcome: { text: '"MARTIN!" you shout, with open arms. His name is not Martin. By the time he has worked that out, you and {who} are round the corner, crying with laughter.', tone: 'good', effects: { points: 24 }, tell: 'A big man grabbed {who}\'s bag in the street. {user} walked up shouting "MARTIN!" and hugged him like an old friend, and the two of them got away while he was still confused.' },
						fail: { text: 'His name actually is Martin, and he wants to know how you know. {who} gets away. You pay for his taxi.', effects: { points: 12, money: -40 }, tone: 'neutral', tell: 'A big man grabbed {who}\'s bag in the street. {user} walked up pretending to know him, calling him Martin. It turned out he really was called Martin. {who} got away while {user} was stuck with him.' }
					},
					{ id: 'walk', label: 'Keep walking', outcome: { text: "You look at your phone and keep walking. You're almost sure {who} didn't see you.", tone: 'bad', next: { step: 'seen', days: [1, 3], chance: 0.7 } } }
				],
				timeout: { text: 'You stood there too long. When the traffic cleared, {who} was gone.', next: { step: 'seen', days: [1, 3], chance: 0.5 } }
			},
			seen: {
				title: '{who} saw you',
				text: '"That was you, across the street," says {who}. It isn\'t a question. "When that man had my bag."',
				where: 'out',
				hours: 12,
				choices: [
					{ id: 'sorry', label: 'Admit it, and say sorry', outcome: { text: '{who} is quiet for a bit. "Thanks for not lying," they say.', effects: { points: -4 }, tell: '{who} was grabbed by a man in the street and saw {user} notice and walk on. When {who} asked, {user} admitted it and said sorry.' } },
					{
						id: 'lie',
						label: "Say it wasn't you",
						odds: { base: 0.2, skill: 'charisma', perLevel: 0.06 },
						outcome: { text: '"Oh," says {who}. "They looked just like you." You feel terrible.' },
						fail: { text: '"You were wearing that coat," says {who}.', tone: 'bad', effects: { points: -25 }, tell: '{who} was grabbed by a man in the street and saw {user} notice and walk on. When {who} asked, {user} lied and said it was somebody else, and {who} knows it is a lie.' }
					}
				],
				timeout: { text: "You never answered {who} about that day. That's an answer too.", tone: 'bad', effects: { points: -18 }, tell: '{who} was grabbed by a man in the street and saw {user} notice and walk on. {who} asked about it, and {user} has not answered.' }
			},
			brother: {
				title: "The big man's brother",
				text: 'A man twice as big as the last one sits down next to you. "You embarrassed my little brother," he says. Then he puts a coffee in front of you. "About time somebody did. You ever thought about doing that for money?"',
				where: 'out',
				hours: 6,
				choices: [
					{ id: 'door', label: 'Work his door for a night', minutes: 240, outcome: { text: 'Four hours of looking calm in a dark coat. {amount} in your hand, and nobody in the queue will ever forget your face.', tone: 'good', effects: { money: 380, notoriety: 4 }, talk: '{user} has been working security on a nightclub door.' } },
					{ id: 'coffee', label: 'Just drink the coffee', minutes: 20, outcome: { text: 'He is into birdwatching. You talk about herons for twenty minutes. It is the best coffee of your week.', tone: 'good', effects: { fatigue: -15 } } },
					{ id: 'no', label: 'Leave, slowly', outcome: { text: 'He watches you go. "Offer stands," he says.' } }
				],
				timeout: { text: "The big man's brother finished both coffees and left a card." }
			}
		}
	},
	{
		id: 'till',
		first: 'ledger',
		when: (g) => g.jobId !== null,
		steps: {
			ledger: {
				title: 'The other set of books',
				text: "You weren't meant to see this. It fell out of a folder at work: a second set of numbers, in your boss's handwriting, and they don't match the first. Somebody has been skimming thousands.",
				where: 'work',
				hours: 24,
				choices: [
					{ id: 'report', label: 'Report it upstairs', outcome: { text: 'You put it on the right desk and say nothing more. It goes very quiet at work.', next: { step: 'fallout', days: [2, 4] } } },
					{
						id: 'squeeze',
						label: 'Let your boss know that you know',
						odds: { base: 0.35, skill: 'charisma', perLevel: 0.06 },
						outcome: { text: '"What do you want?" You let the silence do it. {amount} in an envelope, and glowing feedback on your work.', tone: 'good', effects: { money: 1200, performance: 20, notoriety: 5 }, next: { step: 'pinned', days: [3, 6], chance: 0.6 } },
						fail: { text: '"Know what?" says your boss, feeding the folder into the shredder. Your next review is not a good one.', tone: 'bad', effects: { performance: -25 } }
					},
					{ id: 'quiet', label: 'Put it back and say nothing', outcome: { text: 'You slide it back into the folder. Your boss brings you a coffee the next day, and looks at you a second too long.', effects: { performance: 5 }, next: { step: 'pinned', days: [3, 6], chance: 0.4 } } }
				],
				timeout: { text: 'By the time you had made up your mind, the folder had gone.' }
			},
			fallout: {
				title: 'Somebody upstairs read it',
				text: 'Your boss is carrying a box to the car, with a plant on top. The person from upstairs shakes your hand for a long time. "We look after people who look after us."',
				where: 'work',
				hours: 48,
				choices: [
					{ id: 'bonus', label: 'Ask for a bonus', outcome: { text: '{amount}, by the end of the day.', tone: 'good', effects: { money: 800, performance: 10 } } },
					{ id: 'credit', label: 'Ask for a word in the right ear', outcome: { text: 'Suddenly everyone upstairs knows your name. It does wonders for how your work is seen.', tone: 'good', effects: { performance: 30, standing: 2 } } }
				],
				timeout: { text: 'You never followed it up, but people at work nod at you now.', tone: 'good', effects: { performance: 10 } }
			},
			pinned: {
				title: 'Your name is on it',
				text: 'The accountants are in, and the second set of books has turned up in your locker. Your boss is looking at the ceiling. "I\'m as shocked as anyone," your boss says.',
				where: 'work',
				hours: 12,
				choices: [
					{
						id: 'prove',
						label: 'Take them through the handwriting',
						minutes: 90,
						odds: { base: 0.35, skill: 'logic', perLevel: 0.07 },
						outcome: { text: 'You line up the sevens. Nobody else on earth writes sevens like that. Your boss asks to sit down.', tone: 'good', effects: { performance: 25, standing: 3 }, talk: "{user}'s boss tried to frame them for stealing from work, and {user} proved it." },
						fail: { text: 'Under the lights, your sevens look a lot like those sevens. You pay it back to make it go away.', tone: 'bad', effects: { money: -1200, performance: -30, standing: -5, heat: 10 }, talk: '{user} was accused of stealing from work. {user} says it was the boss.' }
					},
					{ id: 'pay', label: 'Pay it back quietly', cost: 1000, outcome: { text: 'It goes away. So does some of what you thought about people.', effects: { performance: -10 } } }
				],
				timeout: { text: 'You kept your head down, and they took that for an answer.', tone: 'bad', effects: { performance: -35, standing: -5 }, talk: '{user} was accused of stealing from work and never denied it.' }
			}
		}
	},
	{
		id: 'tip',
		first: 'horse',
		when: (g) => g.money >= 200,
		steps: {
			horse: {
				title: 'A sure thing',
				text: 'A tiny man in a jockey\'s cap grabs your elbow. "Next race. Custard Thunder. I can\'t bet on it myself, for reasons." He won\'t let go of your elbow until you answer.',
				where: 'out',
				hours: 2,
				choices: [
					{ id: 'small', label: 'Put on $200', cost: 200, odds: { base: 0.45 }, outcome: { text: 'Custard Thunder wins by so much that the others look parked. {amount} back.', tone: 'good', effects: { money: 900 }, next: { step: 'stable', days: [2, 4] } }, fail: { text: 'Custard Thunder stops halfway to eat a hat.', tone: 'bad', next: { step: 'sorry', days: [2, 4] } } },
					{ id: 'big', label: 'Put on $1,000', cost: 1000, odds: { base: 0.45 }, outcome: { text: 'Custard Thunder wins by so much that the others look parked. {amount} back. Your hands are shaking.', tone: 'good', effects: { money: 4500, notoriety: 2 }, next: { step: 'stable', days: [2, 4] }, talk: '{user} put a thousand dollars on a horse called Custard Thunder, and it won.' }, fail: { text: 'Custard Thunder stops halfway to eat a hat. Your thousand dollars is now a hat.', tone: 'bad', next: { step: 'sorry', days: [2, 4] }, talk: '{user} lost a thousand dollars on a horse called Custard Thunder.' } },
					{ id: 'no', label: 'Ask for your elbow back', outcome: { text: '"Your loss," he says. You do not check the results. (You check the results.)' } }
				],
				timeout: { text: 'The tiny man let go of your elbow and went to find a better one.' }
			},
			stable: {
				title: 'Questions about a horse',
				text: 'Two people from the racing board would like a word. It seems Custard Thunder is not three years old, and may not be entirely a horse from this country.',
				hours: 24,
				choices: [
					{ id: 'tell', label: 'Tell them about the tiny man', outcome: { text: 'You describe his cap in detail. They thank you, and let you keep what you won.', effects: { standing: 2 }, next: { step: 'sorry', days: [3, 5], chance: 0.5 } } },
					{
						id: 'dumb',
						label: 'Say you just liked the name',
						odds: { base: 0.45, skill: 'charisma', perLevel: 0.05 },
						outcome: { text: '"It is a good name," one of them admits.', tone: 'good' },
						fail: { text: "They don't think it's that good a name. There's a fine.", tone: 'bad', effects: { money: -800, heat: 10 } }
					}
				],
				timeout: { text: "You didn't call the racing board back. They sent the fine by post.", tone: 'bad', effects: { money: -600 } }
			},
			sorry: {
				title: 'He owes you one',
				text: 'The tiny man again, out of breath, holding a rope. At the other end of the rope is Custard Thunder. "I need somebody to have a horse for one night," he says.',
				where: 'out',
				hours: 4,
				choices: [
					{ id: 'hide', label: 'Have a horse for one night', minutes: 60, outcome: { text: 'You will need a new rug. In the morning there is {amount} under the feed bucket, and a very small thank you note.', tone: 'good', effects: { money: 700, notoriety: 2 }, talk: '{user} kept a racehorse at home overnight, for reasons that are not clear.' } },
					{ id: 'ride', label: 'Ride it down the high street', minutes: 30, odds: { base: 0.35, skill: 'fitness', perLevel: 0.06 }, outcome: { text: 'You are magnificent. Phones come out. A woman throws you a flower.', tone: 'good', effects: { followers: 300, standing: 3 }, talk: '{user} rode a racehorse down the high street.' }, fail: { text: 'Custard Thunder sees a hat.', tone: 'bad', effects: { fatigue: 25, followers: 120 }, talk: '{user} was thrown by a racehorse in the middle of the high street.' } },
					{ id: 'no', label: 'No horses', outcome: { text: '"Understood," says the tiny man, and leads him away. Custard Thunder looks back at your head, as if it had a hat on it.' } }
				],
				timeout: { text: 'You left the tiny man standing there with his horse.' }
			}
		}
	}
];

// ── Helpers ──

export function getTwist(id: string): TwistStory | null {
	return TWISTS.find((t) => t.id === id) ?? null;
}

/** Whether a step can happen where you are right now. */
export function stepFits(step: TwistStep, game: Pick<Game, 'locationId' | 'homeId' | 'jobId' | 'hour'>): boolean {
	if (step.where === 'home' && game.locationId !== getHome(game.homeId)?.id) return false;
	if (step.where === 'work' && game.locationId !== jobFor(game)?.locationId) return false;
	if (step.where === 'out' && !getLocation(game.locationId).isPublic) return false;
	return !step.night || phaseAt(game.hour).id === 'night';
}

/** The chance a choice works out, 1 when nothing can go wrong. */
export function choiceOdds(choice: TwistChoice, skills: string): number {
	if (!choice.odds) return 1;
	const { base, skill, perLevel = 0 } = choice.odds;
	const odds = base + (skill ? skillLevel(skills, skill) * perLevel : 0);
	return Math.min(TWIST_MAX_ODDS, Math.max(TWIST_MIN_ODDS, odds));
}

/** A random number of minutes within a span of days; `random` is 0-1. */
export function daysToMinutes([from, to]: readonly [number, number], random: number): number {
	return Math.round((from + random * (to - from)) * MINUTES_PER_DAY);
}

/** Fill `{who}`, `{user}` and `{amount}` in a story's text; what isn't given stays as it is. */
export function fillTwist(text: string, values: { who?: string; user?: string; amount?: string }): string {
	return text.replace(/\{(who|user|amount)\}/g, (all, key: 'who' | 'user' | 'amount') => values[key] ?? all);
}
