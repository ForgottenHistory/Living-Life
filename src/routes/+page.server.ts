import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';

export const load: PageServerLoad = async ({ cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		throw redirect(303, '/login');
	}

	const user = await getUserById(parseInt(userId));

	if (!user) {
		// Invalid session, clear cookie and redirect
		cookies.delete('userId', { path: '/' });
		throw redirect(303, '/login');
	}

	// Home has two states: no active life (start one, or resume a paused one),
	// and an active life (its summary, plus the paused ones to switch to).
	const games = await gameService.getAllGames(user.id);
	const activeGame = games.find((g) => g.isActive) ?? null;

	return {
		user,
		activeGame,
		otherGames: games.filter((g) => !g.isActive)
	};
};
