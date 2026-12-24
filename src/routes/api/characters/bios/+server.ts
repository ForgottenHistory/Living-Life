import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { bioService } from '$lib/server/services/bioService';

// GET /api/characters/bios - Ids of the characters still without a Spark and
// Lens bio. The library writes them one request each, so it can show progress.
export const GET: RequestHandler = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	try {
		return json({ missing: await bioService.missing(parseInt(userId)) });
	} catch (error) {
		console.error('Failed to look up missing bios:', error);
		return json({ error: 'Failed to look up missing bios' }, { status: 500 });
	}
};
