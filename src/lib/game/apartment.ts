/**
 * The player's apartment. Prebuilt: every life starts here, and the player
 * doesn't describe it. Shared by client and server — the narrator will use the
 * description when setting scenes at home.
 */
export const APARTMENT = {
	name: 'Your Apartment',
	description:
		'A small studio on the fourth floor. One window over the street, a kitchenette along one wall, a bed that folds out of the other, and just enough floor between them to pace.'
} as const;
