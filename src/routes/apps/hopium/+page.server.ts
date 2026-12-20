import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { hopiumData } from '$lib/server/phoneData';
import '$lib/server/services/catchUps';

// Hopium, the meme coin launchpad: the board is worked out on the client; this is your bags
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
	// The clock may have moved since (chat, texts): rugs and ascensions catch up
	const game = await lifeService.catchUp(active, user.id);

	return { user, ...(await hopiumData(game)) };
};
