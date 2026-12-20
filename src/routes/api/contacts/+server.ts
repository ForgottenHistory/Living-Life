import { json, type RequestHandler } from '@sveltejs/kit';
import { gameService } from '$lib/server/services/gameService';
import { contactService } from '$lib/server/services/contactService';
import { peopleService } from '$lib/server/services/peopleService';
import { unknownNumberService } from '$lib/server/services/unknownNumberService';

// GET /api/contacts - The active life's phone contacts, latest texts first.
// Feeds the phone's Messages, with `unknown`: threads with numbers you don't have, and `blocked`: people you've blocked. `hasLife` false with no active life.
export const GET: RequestHandler = async ({ cookies }) => {
	const userId = cookies.get('userId');
	if (!userId) return json({ error: 'Not authenticated' }, { status: 401 });

	try {
		const game = await gameService.getActiveGame(parseInt(userId));
		if (!game) return json({ hasLife: false, contacts: [], unknown: [], blocked: [] });
		// Texts since the last action count toward how close you are
		await peopleService.credit(game.id);
		// And texts from numbers you don't have (wrong numbers, scammers)
		return json({ hasLife: true, contacts: await contactService.list(game), unknown: await unknownNumberService.list(game), blocked: await contactService.blocked(game.id) });
	} catch (error) {
		console.error('Failed to list contacts:', error);
		return json({ error: 'Failed to list contacts' }, { status: 500 });
	}
};
