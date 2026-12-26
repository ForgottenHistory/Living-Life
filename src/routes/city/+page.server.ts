import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { encounterService } from '$lib/server/services/encounterService';
import { meetupOver } from '$lib/game/meetups';
import { contactService } from '$lib/server/services/contactService';
import { lifeService } from '$lib/server/services/lifeService';
import '$lib/server/services/catchUps';

import { businessService } from '$lib/server/services/businessService';
import { mailService } from '$lib/server/services/mailService';
import { propertyService } from '$lib/server/services/propertyService';

import { undertowService } from '$lib/server/services/undertowService';
import { underworldService } from '$lib/server/services/underworldService';
import { fightService } from '$lib/server/services/fightService';
import { officeService } from '$lib/server/services/officeService';


import { homeLifeService } from '$lib/server/services/homeLifeService';

import { twistService } from '$lib/server/services/twistService';
import { trainingService } from '$lib/server/services/trainingService';
import { employmentService } from '$lib/server/services/employmentService';
import { peopleService } from '$lib/server/services/peopleService';
import { tieService } from '$lib/server/services/tieService';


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

	// Night classes you're in or have taken
	const enrollments = await trainingService.enrollments(game.id);

	// Lottery tickets waiting on a draw
	const { marketService } = await import('$lib/server/services/marketService');
	const lottery = await marketService.tickets(game.id);

	// Businesses you own (with this week's projection) and, standing in one, its applicants
	const business = await businessService.view(game, user.id);

	// Property you let out
	const property = await propertyService.view(game);

	// The fixer's work, heat and the heist
	const underworld = await underworldService.view(game, user.id);

	// Parcels from the dark market left where you are
	const parcels = await undertowService.parcelsHere(game);

	// The fight club's ladder, and the fight you're in
	const fightClub = await fightService.view(game);

	// Your desk at the office, and the day you're in the middle of
	const office = await officeService.view(game, user.id);

	// Today's shift already worked (clocked out early or done)
	const workedToday = await employmentService.workedToday(game);

	// Favours people have asked by text (Do here: helping someone move)
	const favours = await peopleService.openFavours(game);

	// Home life (roommate, parties)
	const homeLife = await homeLifeService.view(game);

	// A plot twist waiting on what you'll do
	const twist = await twistService.view(game);

	// Talk about other characters, at some public places
	const overheard = await tieService.overheard(game);

	return {
		user,
		game,
		overheard,
		twist,
		encounter,
		pulledIntoChat,
		contacts,
		meetups,
		enrollments,
		lottery,
		business,
		property,
		underworld,
		parcels,
		fightClub,
		office,
		homeLife,
		favours,
		// Work agreed to by email, done from Do here at its place
		mailJobs: await mailService.jobs(game),
		workedToday
	};
};
