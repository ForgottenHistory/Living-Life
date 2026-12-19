import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { datingService } from '$lib/server/services/datingService';
import '$lib/server/services/catchUps';

// Spark, the dating app: the deck of people you haven't met, and your matches
export const load: PageServerLoad = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) throw redirect(303, '/login');
	const user = await getUserById(parseInt(userId));
	if (!user) {
		cookies.delete('userId', { path: '/' });
		throw redirect(303, '/login');
	}
	const active = await gameService.getActiveGame(user.id);
	if (!active) throw redirect(303, '/');
	const game = await lifeService.catchUp(active, user.id);
	return {
		user,
		game,
		profiles: await datingService.profiles(game, user.id),
		matches: await datingService.matches(game.id)
	};
};
