import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { goalsService } from '$lib/server/services/goalsService';
import '$lib/server/services/catchUps';

// "Your story": the active life's chapters and every milestone reached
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
		goals: await goalsService.view(game),
		chapters: (await goalsService.chapters(game.id)).map(({ id, day, hour, minute, title, text }) => ({ id, day, hour, minute, title, text })),
		milestones: await goalsService.achieved(game.id)
	};
};
