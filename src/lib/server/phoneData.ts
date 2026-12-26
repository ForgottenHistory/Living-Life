import type { Game, User } from './db/schema';
import { meetupOf, meetupOver } from '$lib/game/meetups';
import { headlineText } from '$lib/game/news';
import { gameService } from './services/gameService';
import { lifeService } from './services/lifeService';
import { encounterService } from './services/encounterService';
import { memoryService, memoryHeading } from './services/memoryService';
import { contactService } from './services/contactService';
import { businessService } from './services/businessService';
import { propertyService } from './services/propertyService';
import { dropshipService } from './services/dropshipService';
import { underworldService } from './services/underworldService';
import { fightService } from './services/fightService';
import { officeService } from './services/officeService';
import { datingService } from './services/datingService';
import { socialService } from './services/socialService';
import { tieService } from './services/tieService';
import { goalsService } from './services/goalsService';
import { trainingService } from './services/trainingService';
import { cityLifeService } from './services/cityLifeService';
import { marketService } from './services/marketService';
import { financeService } from './services/financeService';
import { memecoinService } from './services/memecoinService';
import { personaService } from './services/personaService';
import { textService } from './services/textService';
import { peopleService } from './services/peopleService';
import { mailService } from './services/mailService';
import { casinoService, blackjackView, minesView, rocketView, atTables } from './services/casinoService';
import { loadCharacterStates } from './characterStates';
import './services/catchUps';

type Viewer = Pick<User, 'id'>;

/**
 * What the phone shows (`Phone.svelte`, in MainLayout on every page of the
 * game): the life, and each app's card. Served by GET /api/phone-home.
 */
export async function phoneView(game: Game, user: Viewer) {
	// Exactly what characters recall, so a bad summary is visible rather than mysterious
	const memories = (await memoryService.getMemories(game.id)).map((m) => ({
		key: m.key,
		// Where "Read" goes: the encounter, or the text thread
		characterId: m.characterId,
		href: m.kind === 'text' ? `/phone/${m.characterId}` : `/scene/${m.conversationId}`,
		characterName: m.characterName,
		heading: memoryHeading(m),
		summary: m.summary
	}));

	// Meetups planned by text that are still on, soonest first
	const meetups = (await contactService.list(game))
		.filter((c) => c.meetup && !meetupOver(c.meetup, game))
		.map((c) => ({ characterId: c.characterId, name: c.name, meetup: c.meetup! }))
		.sort((a, b) => a.meetup.day - b.meetup.day || a.meetup.hour - b.meetup.hour);

	// Everyone you know, and this place's regular (peopleService)
	const { peopleService } = await import('./services/peopleService');

	return {
		game,
		memories,
		meetups,
		// The life's feed: rent, moves, level-ups and whatever else happened
		lately: await lifeService.recent(game.id),
		// Night classes you're in or have taken
		enrollments: await trainingService.enrollments(game.id),
		peopleView: await peopleService.cityView(game, user.id, (characterId) =>
			encounterService.isStranger(game, user.id, characterId)
		),
		// Today's paper and the last few "your week" recaps
		headline: headlineText(game.id, game.day, game.cityName),
		// What characters have been up to among themselves
		gossip: await tieService.talk(game),
		recaps: (await cityLifeService.recaps(game.id)).map(({ week, text }) => ({ week, text })),
		// Shares priced now, and lottery tickets waiting on a draw
		portfolio: await marketService.portfolio(game),
		lottery: await marketService.tickets(game.id),
		// Businesses you own, with this week's projection
		business: await businessService.view(game, user.id),
		// Property you let out, and what it brings in
		property: await propertyService.view(game),
		// Customers of your online shop waiting for an answer
		shopTickets: await dropshipService.openTickets(game.id),
		// Heat, reputation, your rival and the heist
		underworld: await underworldService.view(game, user.id),
		// Your place on the fight club's ladder
		fightClub: await fightService.view(game),
		// The office: your project, and what you know about the people there
		office: await officeService.view(game, user.id),
		// Email: what's unread, and the jobs you've said yes to
		mail: { unread: await mailService.unread(game), jobs: await mailService.jobs(game) },
		phoneApps: {
			matches: (await datingService.matches(game.id)).length
		},
		// Your life goal's milestones
		goals: await goalsService.view(game)
	};
}

export type PhoneData = Awaited<ReturnType<typeof phoneView>>;

/**
 * The money app: every ticker priced now, what you own, your orders, and
 * the bank (net worth and its history, savings, credit, bills coming up,
 * the statement).
 */
export async function marketsData(game: Game) {
	const quotes = marketService.quotes(game);
	return {
		game,
		quotes,
		portfolio: await marketService.portfolio(game, quotes),
		orders: await marketService.orders(game.id),
		lottery: await marketService.tickets(game.id),
		property: await propertyService.view(game),
		netWorth: await financeService.netWorth(game),
		history: (await financeService.history(game.id)).map(({ day, cash, savings, investments, debt }) => ({
			day,
			total: Math.round((cash + savings + investments - debt) * 100) / 100
		})),
		statement: await financeService.statement(game.id)
	};
}

/**
 * The casino app: the hand on the table, where you're playing (the Gilded
 * Ace's tables or online), your latest rounds and the life's totals.
 */
export async function casinoData(game: Game) {
	// A rocket left flying settles first (it blew up, or reached its auto cash-out)
	const rocket = await casinoService.rocketNow(game.id);
	if (rocket.settled) game = rocket.settled.game;
	return {
		game,
		atTables: atTables(game),
		hand: blackjackView(await casinoService.currentHand(game.id)),
		board: minesView(await casinoService.currentMines(game.id)),
		rocket: rocketView(rocket.row),
		history: await casinoService.history(game.id),
		stats: await casinoService.stats(game.id)
	};
}

/**
 * Hopium, the meme coin launchpad: the coins themselves are worked out on the
 * client from the life (`$lib/game/memecoins.ts`); this is your bags.
 */
export async function hopiumData(game: Game) {
	return { game, ...(await memecoinService.view(game)) };
}

/** Spark, the dating app: the deck of people you haven't met, and your matches. */
export async function sparkData(game: Game, user: Viewer) {
	const profiles = await datingService.profiles(game, user.id);
	const likesYou = await datingService.likesYou(game, profiles);
	return {
		game,
		profiles,
		matches: await datingService.matches(game.id),
		likesYou,
		status: await datingService.status(game, likesYou.count)
	};
}

/** Lens, the social app: the feed, accounts, trends, notifications and you. */
export async function lensData(game: Game, user: Viewer) {
	return { game, ...(await socialService.view(game, user.id)) };
}

/** Mail: everything that has come, newest first. */
export async function mailData(game: Game) {
	return { game, mails: await mailService.view(game) };
}

/** The active life with whatever fell due settled, or null without one. */
export async function activeLife(userId: number): Promise<Game | null> {
	const active = await gameService.getActiveGame(userId);
	// The clock may have moved since (chat, texts): rent, news, the feed catch up
	return active ? lifeService.catchUp(active, userId) : null;
}

/**
 * A text thread with someone in your phone (the page at /phone/[characterId],
 * and the phone's Messages app through GET /api/phone-app/thread/[characterId]).
 * Null when they're not in your phone; `nearby` (where to go instead) when
 * they're right here as your encounter.
 */
export async function threadData(userId: number, characterId: number) {
	// The thread with them in the active life (made the first time it's opened)
	const thread = await textService.open(userId, characterId);
	if (!thread) return null;

	// They're right here (your encounter): talk to them, don't text them
	if (thread.game.encounterCharacterId === characterId) {
		return {
			nearby: thread.game.encounterConversationId !== null ? `/scene/${thread.game.encounterConversationId}` : '/city'
		};
	}

	// What they remember of meeting you in person (the right-hand panel): the
	// same summaries the city lists and they recall. Not this thread's own,
	// which is on the page already. Newest first.
	const memories = (await memoryService.getMemories(thread.game.id, characterId))
		.filter((m) => m.kind === 'encounter')
		.map((m) => ({
			key: m.key,
			href: `/scene/${m.conversationId}`,
			heading: memoryHeading(m),
			summary: m.summary
		}));

	return {
		memories,
		// Opening the thread reads it
		messages: await textService.seen(thread.conversation.id),
		// Its socket room: their reaction to your text arrives before the reply
		conversationId: thread.conversation.id,
		// Their mood, goal and state (the decision engine's), shown in the header
		characterStatus: {
			mood: thread.conversation.characterMood,
			goal: thread.conversation.characterGoal,
			state: thread.conversation.characterState
				? ((await loadCharacterStates()).find((s) => s.id === thread.conversation.characterState)?.name ?? null)
				: null
		},
		character: {
			id: thread.character.id,
			name: thread.character.name,
			// Full size: the banner and portrait panel are large (a thumbnail blurs)
			image: thread.character.imageData || thread.character.thumbnailData
		},
		game: { day: thread.game.day, hour: thread.game.hour, minute: thread.game.minute },
		// A meetup planned with them, until they've given up waiting
		meetup: (() => {
			const meetup = meetupOf(thread.contact);
			return meetup && !meetupOver(meetup, thread.game) ? meetup : null;
		})(),
		// How close you are (counted up to now)
		relationship: await peopleService.relationshipOf(thread.game.id, characterId),
		// A favour they've asked by text that's still open: answered in the thread
		favour: (await peopleService.openFavours(thread.game, characterId))[0] ?? null,
		// What you have, for a loan they ask for
		money: thread.game.money,
		// You can't text while you're talking to someone in person
		inEncounter: thread.game.encounterConversationId !== null
	};
}
