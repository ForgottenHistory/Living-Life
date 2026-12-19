import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { encounterService } from '$lib/server/services/encounterService';
import { memoryService, memoryHeading } from '$lib/server/services/memoryService';
import { meetupOver } from '$lib/game/meetups';
import { contactService } from '$lib/server/services/contactService';
import { lifeService } from '$lib/server/services/lifeService';
import '$lib/server/services/catchUps';

// ── business imports ──
import { businessService } from '$lib/server/services/businessService';
// (end business imports)

// ── underworld imports ──
import { underworldService } from '$lib/server/services/underworldService';
// (end underworld imports)

// ── apps imports ──
import { datingService } from '$lib/server/services/datingService';
import { socialService } from '$lib/server/services/socialService';
// (end apps imports)

// ── goals imports ──
import { goalsService } from '$lib/server/services/goalsService';
import { homeLifeService } from '$lib/server/services/homeLifeService';
// (end goals imports)


import { trainingService } from '$lib/server/services/trainingService';

import { cityLifeService } from '$lib/server/services/cityLifeService';
import { headlineText } from '$lib/game/news';

export const load: PageServerLoad = async ({ cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		throw redirect(303, '/login');
	}

	const user = await getUserById(parseInt(userId));

	if (!user) {
		cookies.delete('userId', { path: '/' });
		throw redirect(303, '/login');
	}

	// The city is the active life's city. Without one there's nothing to show,
	// and Home is where a life gets started or resumed.
	const active = await gameService.getActiveGame(user.id);
	if (!active) {
		throw redirect(303, '/');
	}
	// Chat and texting move the clock too: settle whatever fell due (rent, …)
	const game = await lifeService.catchUp(active, user.id);

	const encounter = await encounterService.getCurrent(game, user.id);
	// With "Pulled Into Conversation" on, someone coming over takes you straight
	// into the chat. Only before it's engaged: once it has a conversation, coming
	// back here (the back arrow) shows "Continue talking" as usual.
	const pulledIntoChat =
		user.approachStartsChat &&
		encounter?.approach === 'character' &&
		game.encounterConversationId === null;

	// Exactly what characters recall, so a bad summary is visible rather than mysterious
	const memories = (await memoryService.getMemories(game.id)).map((m) => ({
		key: m.key,
		// Where "Read" goes: the encounter, or the text thread
		href: m.kind === 'text' ? `/phone/${m.characterId}` : `/scene/${m.conversationId}`,
		characterName: m.characterName,
		heading: memoryHeading(m),
		summary: m.summary
	}));

	// Who you can call over: the people in your phone
	const people = await contactService.list(game);
	const contacts = people.map(({ characterId, name, image, place, nearby }) => ({
		characterId,
		name,
		image,
		place,
		nearby
	}));

	// Meetups planned by text that are still on, soonest first
	const meetups = people
		.filter((c) => c.meetup && !meetupOver(c.meetup, game))
		.map((c) => ({ characterId: c.characterId, name: c.name, meetup: c.meetup! }))
		.sort((a, b) => a.meetup.day - b.meetup.day || a.meetup.hour - b.meetup.hour);

	// The life's feed: rent, moves, level-ups and whatever else happened
	const lately = await lifeService.recent(game.id);

	// ── careers data ──
	// (end careers data)

	// ── skills data ──
	// Night classes you're in or have taken
	const enrollments = await trainingService.enrollments(game.id);
	// (end skills data)

	// ── people data ──
	// Coworkers, this place's regular, and favours people have asked (peopleService)
	const { peopleService } = await import('$lib/server/services/peopleService');
	const peopleView = await peopleService.cityView(game, user.id, (characterId) => encounterService.isStranger(game, user.id, characterId));
	const favours = await peopleService.openFavours(game);
	// (end people data)

	// ── city life data ──
	// Today's paper and the last few "your week" recaps
	const headline = headlineText(game.id, game.day, game.cityName);
	const recaps = (await cityLifeService.recaps(game.id)).map(({ week, text }) => ({ week, text }));
	// (end city life data)

	// ── money data ──
	// Shares priced now, and lottery tickets waiting on a draw
	const { marketService } = await import('$lib/server/services/marketService');
	const portfolio = await marketService.portfolio(game);
	const lottery = await marketService.tickets(game.id);
	// (end money data)

	// ── business data ──
	// Businesses you own (with this week's projection) and, standing in one, its applicants
	const business = await businessService.view(game, user.id);
	// (end business data)

	// ── underworld data ──
	// The fixer's work, heat, reputation, your rival and the heist
	const underworld = await underworldService.view(game, user.id);
	// (end underworld data)

	// ── apps data ──
	const phoneApps = {
		matches: (await datingService.matches(game.id)).length,
		postsToday: await socialService.postsToday(game.id, game.day)
	};
	// (end apps data)

	// ── goals data ──
	// Your life goal's milestones, and home life (roommate, parties)
	const goals = await goalsService.view(game);
	const homeLife = await homeLifeService.view(game);
	// (end goals data)


	return {
		user,
		game,
		encounter,
		pulledIntoChat,
		memories,
		contacts,
		meetups,
		lately,

		// ── careers return ──
		// (end careers return)

		// ── skills return ──
		enrollments,
		// (end skills return)

		// ── people return ──
		peopleView,
		favours,
		// (end people return)

		// ── city life return ──
		headline,
		recaps,
		// (end city life return)

		// ── money return ──
		portfolio,
		lottery,
		// (end money return)

		// ── business return ──
		business,
		// (end business return)

		// ── underworld return ──
		underworld,
		// (end underworld return)

		// ── apps return ──
		phoneApps,
		// (end apps return)

		// ── goals return ──
		goals,
		homeLife,
		// (end goals return)

	};
};
