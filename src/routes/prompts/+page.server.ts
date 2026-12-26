import type { PageServerLoad } from './$types';
import { redirect } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { users } from '$lib/server/db/schema';
import { eq } from 'drizzle-orm';
import { readDefaultPrompt } from '$lib/server/prompts';

export const load: PageServerLoad = async ({ cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		throw redirect(302, '/login');
	}

	const [user] = await db.select().from(users).where(eq(users.id, parseInt(userId))).limit(1);

	if (!user) {
		throw redirect(302, '/login');
	}

	// Their defaults are read from the files, rather than copied into the page
	const hackDefaults = {
		file: (await readDefaultPrompt('content_hack_file')) ?? '',
		paper: (await readDefaultPrompt('content_hack_paper')) ?? '',
		photo: (await readDefaultPrompt('image_hack_photo')) ?? ''
	};

	return { user, hackDefaults };
};
