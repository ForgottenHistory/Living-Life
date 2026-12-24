import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { characters } from '$lib/server/db/schema';
import { generateThumbnail } from '$lib/server/utils/thumbnail';
import { and, eq } from 'drizzle-orm';

export const PUT: RequestHandler = async ({ params, request, cookies }) => {
	const userId = cookies.get('userId');

	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const characterId = parseInt(params.id);
		const { imageData } = await request.json();

		if (!imageData || typeof imageData !== 'string') {
			return json({ error: 'Invalid image data' }, { status: 400 });
		}

		// The thumbnail goes with it: most of the app shows that one. If it can't
		// be made, none (the full image is shown instead) rather than the old one
		const thumbnailData = await generateThumbnail(imageData);
		await db
			.update(characters)
			.set({ imageData, thumbnailData })
			.where(and(eq(characters.id, characterId), eq(characters.userId, parseInt(userId))));

		return json({ success: true });
	} catch (error) {
		console.error('Error updating character image:', error);
		return json({ error: 'Failed to update character image' }, { status: 500 });
	}
};
