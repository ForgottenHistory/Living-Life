import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { contactService } from '$lib/server/services/contactService';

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

	// The phone belongs to the active life, as the city does: no life, nothing to show.
	const game = await gameService.getActiveGame(user.id);
	if (!game) {
		throw redirect(303, '/');
	}

	return { user, contacts: await contactService.list(game.id) };
};
