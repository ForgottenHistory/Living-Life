import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Contact, Game } from '$lib/server/db/schema';
import { GameActionError } from '$lib/server/services/gameActionError';
import { gameService } from '$lib/server/services/gameService';
import { contactService } from '$lib/server/services/contactService';
import { textService } from '$lib/server/services/textService';
import { placeService } from '$lib/server/services/placeService';
import type { Location } from '$lib/game/city';
import { meetupOf } from '$lib/game/meetups';

/**
 * Plan or call off a meetup with them, in the active life. Takes no time.
 * Either way the thread gets a notice saying so (none for calling off
 * nothing). Returns { meetup, messages }.
 */
async function handle(
	cookies: { get(name: string): string | undefined },
	characterIdParam: string,
	change: (game: Game, userId: number, characterId: number) => Promise<Contact>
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
		const before = await contactService.get(game.id, characterId);
		const previous = before ? meetupOf(before) : null;
		const meetup = meetupOf(await change(game, parseInt(userId), characterId));
		const noticeOf = meetup ?? previous;
		const messages = noticeOf ? await textService.meetupNotice(parseInt(userId), characterId, noticeOf, !meetup) : null;
		return json({ meetup, messages });
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to change the meetup:', error);
		return json({ error: 'Failed to change the meetup' }, { status: 500 });
	}
}

// POST /api/phone/[characterId]/meetup - Plan one ({ locationId, day, hour }),
// replacing any plan with them. { theirPlace: true } instead of a locationId
// meets at their own place, written first if it doesn't exist yet (a Content
// LLM call); it comes back as `place`, for the page's location registry.
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const body = await request.json().catch(() => ({}));
	let place: Location | null = null;
	const response = await handle(cookies, params.characterId, async (game, userId, characterId) => {
		if (body.theirPlace === true) {
			if (!(await contactService.get(game.id, characterId))) {
				throw new GameActionError("You don't have their number", 404);
			}
			place = await placeService.ensure(game, userId, characterId);
		}
		const locationId = place ? place.id : String(body.locationId ?? '');
		return contactService.planMeetup(game, characterId, locationId, Number(body.day), Number(body.hour));
	});
	if (!place || !response.ok) return response;
	return json({ ...(await response.json()), place });
};

// DELETE /api/phone/[characterId]/meetup - Call it off.
export const DELETE: RequestHandler = async ({ cookies, params }) => {
	return handle(cookies, params.characterId, (game, _userId, characterId) => contactService.cancelMeetup(game, characterId));
};
