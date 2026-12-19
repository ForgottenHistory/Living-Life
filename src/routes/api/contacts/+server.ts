import { json, type RequestHandler } from '@sveltejs/kit';
import { gameService } from '$lib/server/services/gameService';
import { contactService } from '$lib/server/services/contactService';
import { peopleService } from '$lib/server/services/peopleService';

// GET /api/contacts - The active life's phone contacts, latest texts first.
// Feeds the left sidebar's Phone view. `hasLife` false with no active life.
export const GET: RequestHandler = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	try {
		const game = await gameService.getActiveGame(parseInt(userId));
		if (!game) return json({ hasLife: false, contacts: [] });
		// Texts since the last action count toward how close you are
		await peopleService.credit(game.id);
		return json({ hasLife: true, contacts: await contactService.list(game) });
	} catch (error) {
		console.error('Failed to list contacts:', error);
		return json({ error: 'Failed to list contacts' }, { status: 500 });
	}
};
