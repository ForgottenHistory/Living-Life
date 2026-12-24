import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { characters } from '$lib/server/db/schema';
import { and, asc, count, desc, eq, or, sql } from 'drizzle-orm';

// GET - One page of the library: ?search= &offset= &limit= (no limit = all),
// &sort=newest|oldest|random (random takes a &seed=, and the same seed gives the
// same order, so pages don't repeat or skip anyone), &thumbnails=1 to leave the full-size images out. Only what a card shows is
// sent; the whole character comes from /api/characters/[id].
export const GET: RequestHandler = async ({ cookies, url }) => {
	try {
		const userId = cookies.get('userId');

		if (!userId) {
			return json({ error: 'Not authenticated' }, { status: 401 });
		}

		const search = url.searchParams.get('search')?.trim().toLowerCase();
		const offset = Math.max(0, parseInt(url.searchParams.get('offset') ?? '') || 0);
		const limit = parseInt(url.searchParams.get('limit') ?? '') || -1; // -1 is no limit in SQLite
		const sort = url.searchParams.get('sort');
		const seed = parseInt(url.searchParams.get('seed') ?? '') || 1;
		const thumbnailsOnly = url.searchParams.get('thumbnails') === '1';

		const owned = eq(characters.userId, parseInt(userId));
		// instr rather than LIKE, so % and _ in a search are just characters
		const matches = search
			? and(
					owned,
					or(
						sql`instr(lower(${characters.name}), ${search}) > 0`,
						sql`instr(lower(${characters.description}), ${search}) > 0`
					)
				)
			: owned;

		// Ids scrambled by the seed; squaring breaks up the even steps between them.
		// Both factors stay under 2^31, so the products fit SQLite's integers.
		const scrambled = sql`((${characters.id} * ${seed % 2147483647}) % 2147483647)`;
		const order =
			sort === 'random'
				? [sql`(${scrambled} * ${scrambled}) % 2147483647`, asc(characters.id)]
				: [sort === 'newest' ? desc(characters.id) : asc(characters.id)];

		const [{ total }] = await db.select({ total: count() }).from(characters).where(owned);
		const [{ matching }] = await db.select({ matching: count() }).from(characters).where(matches);

		const page = await db
			.select({
				id: characters.id,
				name: characters.name,
				description: characters.description,
				thumbnailData: characters.thumbnailData,
				imageData: thumbnailsOnly
					? sql<string | null>`CASE WHEN ${characters.thumbnailData} IS NULL THEN ${characters.imageData} END`
					: characters.imageData
			})
			.from(characters)
			.where(matches)
			.orderBy(...order)
			.limit(limit)
			.offset(offset);

		return json({ characters: page, total, matching });
	} catch (error: any) {
		console.error('Failed to get characters:', error);
		return json({ error: 'Failed to get characters' }, { status: 500 });
	}
};
