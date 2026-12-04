/**
 * The city. Prebuilt: every life gets the same authored set of locations, and
 * nothing here is generated. Shared by client and server.
 *
 * `games.locationId` stores one of these ids. Ids are stored, so renaming a
 * location is free but changing or removing an id strands saves that are
 * standing there — `getLocation()` falls back to the apartment for that reason.
 */

export interface OpeningHours {
	/** Hour it opens, 0-23. */
	open: number;
	/** Hour it closes, 0-24. May be lower than `open` for places open past midnight. */
	close: number;
}

export interface Location {
	id: string;
	name: string;
	/** What it's like there. The narrator will use this to set scenes. */
	description: string;
	/** Null means always open. */
	hours: OpeningHours | null;
	/** Public places are where you can run into people. Home is not. */
	isPublic: boolean;
}

export const HOME_LOCATION_ID = 'apartment';

/** Hours it takes to get from one location to another. */
export const TRAVEL_HOURS = 1;

export const LOCATIONS: readonly Location[] = [
	{
		id: HOME_LOCATION_ID,
		name: 'Your Apartment',
		description:
			'A small studio on the fourth floor. One window over the street, a kitchenette along one wall, a bed that folds out of the other, and just enough floor between them to pace.',
		hours: null,
		isPublic: false
	},
	{
		id: 'cafe',
		name: 'Corner Café',
		description:
			'A narrow café with steamed-up windows, mismatched chairs and a chalkboard menu nobody has updated in years. Regulars nurse one cup for hours.',
		hours: { open: 7, close: 19 },
		isPublic: true
	},
	{
		id: 'park',
		name: 'City Park',
		description:
			'Gravel paths, a duck pond, and benches facing the water. Joggers in the morning, families in the afternoon, and quiet after dark.',
		hours: null,
		isPublic: true
	},
	{
		id: 'office',
		name: 'The Office',
		description:
			'An open-plan floor of desks and humming monitors on the sixth storey of a glass tower. Someone always has a meeting.',
		hours: { open: 8, close: 18 },
		isPublic: true
	},
	{
		id: 'bar',
		name: 'The Low Light',
		description:
			'A dim basement bar with a long wooden counter, a jukebox stuck on old records, and booths in the back for people who want to talk.',
		hours: { open: 18, close: 2 },
		isPublic: true
	}
];

export function getLocation(id: string): Location {
	return LOCATIONS.find((l) => l.id === id) ?? LOCATIONS[0];
}

export function isKnownLocation(id: string): boolean {
	return LOCATIONS.some((l) => l.id === id);
}

/** Whether a location is open at a given hour. Handles hours past midnight. */
export function isOpenAt(location: Location, hour: number): boolean {
	if (!location.hours) return true;
	const { open, close } = location.hours;
	if (open === close) return true;
	return open < close ? hour >= open && hour < close : hour >= open || hour < close;
}

/** "07:00–19:00", or "Always open". */
export function hoursLabel(location: Location): string {
	if (!location.hours) return 'Always open';
	const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
	return `${pad(location.hours.open)}–${pad(location.hours.close)}`;
}
