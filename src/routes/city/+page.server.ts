import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { encounterService } from '$lib/server/services/encounterService';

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
	const game = await gameService.getActiveGame(user.id);
	if (!game) {
		throw redirect(303, '/');
	}

	const encounter = await encounterService.getCurrent(game.encounterCharacterId, user.id, game.encounterApproach);

	return { user, game, encounter };
};
