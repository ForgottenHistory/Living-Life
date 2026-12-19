import { loadCharacterStates } from '$lib/server/characterStates';
import { redirect, error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { textService } from '$lib/server/services/textService';
import { memoryService, memoryHeading } from '$lib/server/services/memoryService';
import { meetupOf, meetupOver } from '$lib/game/meetups';
import { peopleService } from '$lib/server/services/peopleService';

export const load: PageServerLoad = async ({ params, cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		throw redirect(303, '/login');
	}

	const user = await getUserById(parseInt(userId));

	if (!user) {
		cookies.delete('userId', { path: '/' });
		throw redirect(303, '/login');
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		throw error(400, 'Invalid contact');
	}

	// The thread with them in the active life (made the first time it's opened)
	const thread = await textService.open(user.id, characterId);
	if (!thread) {
		throw error(404, 'Not in your phone');
	}

	// They're right here (your encounter): talk to them, don't text them
	if (thread.game.encounterCharacterId === characterId) {
		throw redirect(
			303,
			thread.game.encounterConversationId !== null ? `/scene/${thread.game.encounterConversationId}` : '/city'
		);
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
		user,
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
		// You can't text while you're talking to someone in person
		inEncounter: thread.game.encounterConversationId !== null
	};
};
