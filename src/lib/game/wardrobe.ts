/**
 * Clothes: what you wear shows. Outfits are bought at the clothing store
 * (`CLOTHING_STORE_ID`) and kept (`games.wardrobe`, JSON ids); the one you
 * have on is `games.outfitId`, put in your profile ("dressed in …") so
 * characters see it. Changing into one you own is free and takes no time.
 * The club's bouncer turns away anyone below `CLUB_DRESS_TIER` at night.
 * Shared by client and server.
 */

export const CLOTHING_STORE_ID = 'boutique';

export const OUTFIT_TIERS = [
	{ tier: 1, label: 'Cheap' },
	{ tier: 2, label: 'Casual' },
	{ tier: 3, label: 'Smart' },
	{ tier: 4, label: 'Designer' }
] as const;

export interface Outfit {
	id: string;
	name: string;
	tier: number;
	price: number;
	/** How it reads in the profile: "{user} is dressed in …". */
	looks: string;
}

export const STARTING_OUTFIT_ID = 'basics';

export const OUTFITS: readonly Outfit[] = [
	{ id: 'basics', name: 'Old basics', tier: 1, price: 0, looks: 'a faded T-shirt and old jeans' },
	{ id: 'streetwear', name: 'Streetwear', tier: 2, price: 70, looks: 'a clean hoodie, dark jeans and fresh trainers' },
	{ id: 'sporty', name: 'Athleisure', tier: 2, price: 90, looks: 'a fitted track jacket, joggers and running shoes' },
	{ id: 'smart-casual', name: 'Smart casual', tier: 3, price: 220, looks: 'a crisp shirt, tailored trousers and polished leather shoes' },
	{ id: 'evening', name: 'Evening wear', tier: 3, price: 320, looks: 'a sleek black evening outfit' },
	{ id: 'designer-suit', name: 'Designer suit', tier: 4, price: 1500, looks: 'a sharp designer suit that clearly cost a fortune' },
	{ id: 'designer-evening', name: 'Designer evening wear', tier: 4, price: 1900, looks: 'head-turning designer evening wear' }
];

/** Hours trying things on and paying. */
export const SHOPPING_HOURS = 1;

/** Lowest tier the club's bouncer lets in at night. */
export const CLUB_DRESS_TIER = 2;
export const CLUB_LOCATION_ID = 'club';

export function getOutfit(id: string | null | undefined): Outfit {
	return OUTFITS.find((o) => o.id === id) ?? OUTFITS[0];
}

export function tierLabel(tier: number): string {
	return OUTFIT_TIERS.find((t) => t.tier === tier)?.label ?? '';
}

export function parseWardrobe(json: string | null | undefined): string[] {
	try {
		const ids = JSON.parse(json ?? '[]');
		const owned = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && OUTFITS.some((o) => o.id === id)) : [];
		return owned.includes(STARTING_OUTFIT_ID) ? owned : [STARTING_OUTFIT_ID, ...owned];
	} catch {
		return [STARTING_OUTFIT_ID];
	}
}

/**
 * Why the club's bouncer won't let you in dressed like that, or null. Judged
 * on what you're wearing when you set off (assertCanTravel).
 */
export function bouncerProblem(game: { outfitId?: string | null }, locationId: string): string | null {
	if (locationId !== CLUB_LOCATION_ID) return null;
	const outfit = getOutfit(game.outfitId);
	if (outfit.tier >= CLUB_DRESS_TIER) return null;
	return `The bouncer at the club won't let you in wearing ${outfit.looks}. Dress up a bit (${tierLabel(CLUB_DRESS_TIER).toLowerCase()} or better).`;
}
