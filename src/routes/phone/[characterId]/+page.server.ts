import { redirect, error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { textService } from '$lib/server/services/textService';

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

	return {
		user,
		messages: await textService.getMessages(thread.conversation.id),
		character: {
			id: thread.character.id,
			name: thread.character.name,
			// Full size: the banner and portrait panel are large (a thumbnail blurs)
			image: thread.character.imageData || thread.character.thumbnailData
		},
		game: { day: thread.game.day, hour: thread.game.hour, minute: thread.game.minute },
		// You can't text while you're talking to someone in person
		inEncounter: thread.game.encounterConversationId !== null
	};
};
