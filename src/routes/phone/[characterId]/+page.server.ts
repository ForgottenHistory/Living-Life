import { redirect, error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getUserById } from '$lib/server/auth';
import { threadData } from '$lib/server/phoneData';

export const load: PageServerLoad = async ({ params, cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		throw redirect(303, '/login');
	}

	const user = await getUserById(parseInt(userId));

	if (!user) {
		cookies.delete('userId', { path: '/' });
		throw redirect(303, '/login');
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		throw error(400, 'Invalid contact');
	}

	const thread = await threadData(user.id, characterId);
	if (!thread) {
		throw error(404, 'Not in your phone');
	}
	// They're right here (your encounter): talk to them, don't text them
	if (thread.nearby !== undefined) {
		throw redirect(303, thread.nearby);
	}

	return { user, ...thread };
};
