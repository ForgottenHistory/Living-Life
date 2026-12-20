import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { gameService } from '$lib/server/services/gameService';
import { peopleService } from '$lib/server/services/peopleService';
import { textService } from '$lib/server/services/textService';
import { contactService } from '$lib/server/services/contactService';
import { meetupOf } from '$lib/game/meetups';

// POST /api/phone/[characterId]/favour - Answer the favour they've asked by
// text ({ yes }): yes says yes (a loan is handed over now), no says no or
// backs out. Takes no time. The thread gets a notice saying so. Returns
// { favour, meetup, messages, game }: their favour if it's still open, the
// meetup with them (saying yes to their thing plans one, backing out calls it
// off), the thread, and the game (a loan took money).
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	try {
		const body = await request.json().catch(() => ({}));
		const game = await gameService.getActiveGame(parseInt(userId));
		if (!game) {
			return json({ error: 'No active life' }, { status: 404 });
		}
		const updated = await peopleService.answer(game, parseInt(userId), characterId, body.yes === true);
		const thread = await textService.open(parseInt(userId), characterId);
		const [favour] = await peopleService.openFavours(updated, characterId);
		const contact = await contactService.get(updated.id, characterId);
		return json({
			favour: favour ?? null,
			meetup: contact ? meetupOf(contact) : null,
			messages: thread ? await textService.seen(thread.conversation.id) : null,
			game: updated
		});
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to answer the favour:', error);
		return json({ error: 'Failed to answer the favour' }, { status: 500 });
	}
};
