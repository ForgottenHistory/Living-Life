import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/wallpaper - The desktop's wallpaper ({ wallpaper: locationId | null })
export const POST = gameAction('change the wallpaper', async ({ gameId, userId, body }) => {
	if (body.wallpaper !== null && typeof body.wallpaper !== 'string') throw new GameActionError('wallpaper must be a place or null', 400);
	return computerService.setWallpaper(gameId, userId, body.wallpaper as string | null);
});
