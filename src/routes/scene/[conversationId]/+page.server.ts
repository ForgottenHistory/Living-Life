import { redirect, error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { sceneService } from '$lib/server/services/sceneService';
import { contactService } from '$lib/server/services/contactService';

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

	const conversationId = parseInt(params.conversationId);
	if (!Number.isFinite(conversationId)) {
		throw error(400, 'Invalid scene');
	}

	// Resolved by conversation id, as in Tenants: one character can have many
	// encounters, and each is its own conversation.
	const scene = await sceneService.get(conversationId, user.id);
	if (!scene) {
		throw error(404, 'Scene not found');
	}

	return {
		user,
		conversationId,
		messages: await sceneService.getMessages(conversationId),
		character: {
			id: scene.character.id,
			name: scene.character.name,
			imageData: scene.character.imageData,
			thumbnailData: scene.character.thumbnailData
		},
		game: {
			id: scene.game.id,
			day: scene.game.day,
			hour: scene.game.hour,
			minute: scene.game.minute,
			hunger: scene.game.hunger,
			fatigue: scene.game.fatigue,
			homeId: scene.game.homeId,
			vehicleId: scene.game.vehicleId,
			money: scene.game.money
		},
		// Where you are: while it's live, where you are now (you may have gone
		// somewhere together); once it's over, where the encounter happened,
		// fixed at Engage, so an ended scene read later still names the place.
		locationId: scene.isLive
			? scene.game.locationId
			: (scene.conversation.encounterLocationId ?? scene.game.locationId),
		isLive: scene.isLive,
		// Whether they're in your phone (swapped here or in an earlier encounter)
		hasNumber: (await contactService.get(scene.game.id, scene.character.id)) !== null
	};
};
