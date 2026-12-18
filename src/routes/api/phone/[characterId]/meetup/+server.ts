import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Contact, Game } from '$lib/server/db/schema';
import { GameActionError } from '$lib/server/services/gameActionError';
import { gameService } from '$lib/server/services/gameService';
import { contactService } from '$lib/server/services/contactService';
import { meetupOf } from '$lib/game/meetups';

/** Plan or call off a meetup with them, in the active life. Takes no time. */
async function handle(
	cookies: { get(name: string): string | undefined },
	characterIdParam: string,
	change: (game: Game, characterId: number) => Promise<Contact>
) {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(characterIdParam);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	try {
		const game = await gameService.getActiveGame(parseInt(userId));
		if (!game) {
			return json({ error: 'No active life' }, { status: 404 });
		}
		const contact = await change(game, characterId);
		return json({ meetup: meetupOf(contact) });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to change the meetup:', error);
		return json({ error: 'Failed to change the meetup' }, { status: 500 });
	}
}

// POST /api/phone/[characterId]/meetup - Plan one ({ locationId, day, hour }),
// replacing any plan with them. Returns { meetup }.
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const body = await request.json().catch(() => ({}));
	return handle(cookies, params.characterId, (game, characterId) =>
		contactService.planMeetup(game, characterId, String(body.locationId ?? ''), Number(body.day), Number(body.hour))
	);
};

// DELETE /api/phone/[characterId]/meetup - Call it off. Returns { meetup: null }.
export const DELETE: RequestHandler = async ({ cookies, params }) => {
	return handle(cookies, params.characterId, (game, characterId) => contactService.cancelMeetup(game, characterId));
};
