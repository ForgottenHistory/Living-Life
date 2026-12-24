import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { bioService, descriptionOf } from '$lib/server/services/bioService';

async function findCharacter(cookieUserId: string | undefined, id: string) {
	if (!cookieUserId) return { error: json({ error: 'Not authenticated' }, { status: 401 }) };
	const userId = parseInt(cookieUserId);
	const characterId = parseInt(id);
	if (isNaN(characterId)) return { error: json({ error: 'Invalid character ID' }, { status: 400 }) };
	const character = await bioService.subject(characterId, userId);
	if (!character) return { error: json({ error: 'Character not found' }, { status: 404 }) };
	return { character, userId };
}

// GET - The bio shown on Spark and Lens ('' when none is written yet)
export const GET: RequestHandler = async ({ params, cookies }) => {
	const found = await findCharacter(cookies.get('userId'), params.id);
	if (found.error) return found.error;
	return json({ bio: await bioService.get(found.character.id) });
};

// PUT - Save a bio. An empty one removes it.
export const PUT: RequestHandler = async ({ params, cookies, request }) => {
	const found = await findCharacter(cookies.get('userId'), params.id);
	if (found.error) return found.error;
	const { bio } = await request.json();
	if (typeof bio !== 'string') return json({ error: 'Invalid bio' }, { status: 400 });
	return json({ bio: await bioService.set(found.character.id, bio) });
};

// POST - Write a bio from the description. Returned for review; with ?save=1
// it's saved, unless they already have one.
export const POST: RequestHandler = async ({ params, cookies, url }) => {
	const found = await findCharacter(cookies.get('userId'), params.id);
	if (found.error) return found.error;
	const { character, userId } = found;
	if (!descriptionOf(character).trim()) {
		return json({ error: 'This character has no description to write a bio from' }, { status: 400 });
	}

	try {
		const save = url.searchParams.get('save') === '1';
		const bio = save ? await bioService.fill(character, userId) : await bioService.generate(character, userId);
		return json({ bio });
	} catch (error) {
		console.error('Failed to write bio:', error);
		const message = error instanceof Error ? error.message : 'Failed to write bio';
		return json({ error: message }, { status: 500 });
	}
};
