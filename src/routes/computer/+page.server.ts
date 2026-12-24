import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { gameService } from '$lib/server/services/gameService';
import { lifeService } from '$lib/server/services/lifeService';
import { encounterService } from '$lib/server/services/encounterService';
import { computerService } from '$lib/server/services/computerService';
import { arcadeService } from '$lib/server/services/arcadeService';
import { mailService } from '$lib/server/services/mailService';
import { headlineText } from '$lib/game/news';
import { computerReady } from '$lib/game/computer';
import '$lib/server/services/catchUps';

// The home computer's desktop: only at home, with it set up there (the city
// page's Do here sets it up). Anywhere else goes back to the city.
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
	if (game.homeId === null || game.locationId !== game.homeId || !computerReady(game)) throw redirect(303, '/city');

	return {
		user,
		game,
		// Someone at home with you (the roommate), so the desktop can say so
		encounter: await encounterService.getCurrent(game, user.id),
		notes: await computerService.notes(game.id),
		// The Arcade: your bests this week, last week and ever
		arcade: await arcadeService.summary(game),
		// Unread email, on the desktop's icon
		unreadMail: await mailService.unread(game),
		// The Activity app, and the terminal's `news`
		lately: await lifeService.recent(game.id, 40),
		headline: headlineText(game.id, game.day, game.cityName)
	};
};
