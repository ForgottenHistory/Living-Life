import { logger } from '$lib/server/utils/logger';
import type { Handle } from '@sveltejs/kit';
import { placeService } from '$lib/server/services/placeService';

// Initialize logger on server start
logger.info('Server started');

export const handle: Handle = async ({ event, resolve }) => {
	// Characters' own places are locations too (city.ts' registry): known before
	// anything looks one up. Loaded on the first request, then instant.
	await placeService.loadAll();
	const response = await resolve(event);
	return response;
};
