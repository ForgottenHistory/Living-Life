import type { LayoutServerLoad } from './$types';
import { gameService } from '$lib/server/services/gameService';
import { placeService } from '$lib/server/services/placeService';

// Characters' own places in the active life, for the client's location
// registry (city.ts): getLocation() knows them on every page.
export const load: LayoutServerLoad = async ({ cookies }) => {
	const userId = parseInt(cookies.get('userId') ?? '');
	if (!Number.isFinite(userId)) return { places: [] };
	const game = await gameService.getActiveGame(userId);
	return { places: game ? await placeService.forGame(game.id) : [] };
};
