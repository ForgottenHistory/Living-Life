import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { casinoService, blackjackView } from '$lib/server/services/casinoService';
import { CASINO_LOCATION_ID } from '$lib/game/casino';
import '$lib/server/services/catchUps';

// The casino floor: only while you're there (the page says when it's closed)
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
	if (active.locationId !== CASINO_LOCATION_ID) throw redirect(303, '/city');
	const game = await lifeService.catchUp(active, user.id);

	return {
		user,
		game,
		hand: blackjackView(await casinoService.currentHand(game.id))
	};
};
