import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { personaService } from '$lib/server/services/personaService';
import { socialService } from '$lib/server/services/socialService';
import '$lib/server/services/catchUps';

// Lens, the social feed: your contacts' posts and yours, newest first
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
	// The feed fills in on the catch-up (posts since you last looked)
	const game = await lifeService.catchUp(active, user.id);
	const userName = (await personaService.getActiveUserInfo(user.id)).name;
	return { user, game, userName, posts: await socialService.feed(game.id, userName) };
};
