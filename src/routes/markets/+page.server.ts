import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { marketService } from '$lib/server/services/marketService';
import '$lib/server/services/catchUps';

// The stock market of the active life: every ticker priced now, and what you own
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
	// The clock may have moved since (chat, texts): market news and the lottery catch up
	const game = await lifeService.catchUp(active, user.id);

	const quotes = marketService.quotes(game);
	return {
		user,
		game,
		quotes,
		portfolio: await marketService.portfolio(game, quotes)
	};
};
