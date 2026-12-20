import type { LayoutServerLoad } from './$types';
import { gameService } from '$lib/server/services/gameService';
import { placeService } from '$lib/server/services/placeService';

// Characters' own places in the active life, for the client's location
// registry (city.ts): getLocation() knows them on every page.
// Whether the sidebar and top bar are hidden (cookies MainLayout writes), so a
// page is drawn with them hidden from the start instead of sliding them away.
export const load: LayoutServerLoad = async ({ cookies }) => {
	const bars = {
		sidebarCollapsed: cookies.get('sidebarCollapsed') === 'true',
		topbarCollapsed: cookies.get('topbarCollapsed') === 'true'
	};
	const userId = parseInt(cookies.get('userId') ?? '');
	if (!Number.isFinite(userId)) return { places: [], bars };
	const game = await gameService.getActiveGame(userId);
	return { places: game ? await placeService.forGame(game.id) : [], bars };
};
