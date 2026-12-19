import type { Game, User } from './db/schema';
import { meetupOver } from '$lib/game/meetups';
import { headlineText } from '$lib/game/news';
import { gameService } from './services/gameService';
import { lifeService } from './services/lifeService';
import { encounterService } from './services/encounterService';
import { memoryService, memoryHeading } from './services/memoryService';
import { contactService } from './services/contactService';
import { businessService } from './services/businessService';
import { underworldService } from './services/underworldService';
import { datingService } from './services/datingService';
import { socialService } from './services/socialService';
import { goalsService } from './services/goalsService';
import { trainingService } from './services/trainingService';
import { cityLifeService } from './services/cityLifeService';
import { marketService } from './services/marketService';
import { personaService } from './services/personaService';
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

	// Coworkers, this place's regular, and favours people have asked (peopleService)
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
		favours: await peopleService.openFavours(game),
		// Today's paper and the last few "your week" recaps
		headline: headlineText(game.id, game.day, game.cityName),
		recaps: (await cityLifeService.recaps(game.id)).map(({ week, text }) => ({ week, text })),
		// Shares priced now, and lottery tickets waiting on a draw
		portfolio: await marketService.portfolio(game),
		lottery: await marketService.tickets(game.id),
		// Businesses you own, with this week's projection
		business: await businessService.view(game, user.id),
		// Heat, reputation, your rival and the heist
		underworld: await underworldService.view(game, user.id),
		phoneApps: {
			matches: (await datingService.matches(game.id)).length,
			postsToday: await socialService.postsToday(game.id, game.day)
		},
		// Your life goal's milestones
		goals: await goalsService.view(game)
	};
}

export type PhoneData = Awaited<ReturnType<typeof phoneView>>;

/** The stock market: every ticker priced now, and what you own. */
export async function marketsData(game: Game) {
	const quotes = marketService.quotes(game);
	return { game, quotes, portfolio: await marketService.portfolio(game, quotes) };
}

/** Spark, the dating app: the deck of people you haven't met, and your matches. */
export async function sparkData(game: Game, user: Viewer) {
	return {
		game,
		profiles: await datingService.profiles(game, user.id),
		matches: await datingService.matches(game.id)
	};
}

/** Lens, the social feed: your contacts' posts and yours, newest first. */
export async function lensData(game: Game, user: Viewer) {
	const userName = (await personaService.getActiveUserInfo(user.id)).name;
	return { game, userName, posts: await socialService.feed(game.id, userName) };
}

/** The active life with whatever fell due settled, or null without one. */
export async function activeLife(userId: number): Promise<Game | null> {
	const active = await gameService.getActiveGame(userId);
	// The clock may have moved since (chat, texts): rent, news, the feed catch up
	return active ? lifeService.catchUp(active, userId) : null;
}
