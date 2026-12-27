/**
 * The city. Prebuilt: every life gets the same authored set of locations, and
 * nothing here is generated. Shared by client and server.
 *
 * `games.locationId` stores one of these ids. Ids are stored, so renaming a
 * location is free but changing or removing an id strands saves that are
 * standing there — `getLocation()` falls back to the apartment for that reason.
 */

import { phaseAt, type PhaseId } from './clock';

export interface OpeningHours {
	/** Hour it opens, 0-23. */
	open: number;
	/** Hour it closes, 0-24. May be lower than `open` for places open past midnight. */
	close: number;
}

export interface Location {
	id: string;
	name: string;
	/** What the place is. The narrator uses this to set scenes. */
	description: string;
	/**
	 * What it's like there right now, per phase of the day: who's around, the
	 * light, the noise. Goes into scenes after `description`, so morning and
	 * evening read differently. Closed phases are written too: nothing yet moves
	 * you out of a place when it closes around you.
	 */
	atPhase: Record<PhaseId, string>;
	/** Null means always open. */
	hours: OpeningHours | null;
	/** Public places are where you can run into people. Home is not. */
	isPublic: boolean;
	/**
	 * A private room for hire (love hotel, karaoke box, screening room): not
	 * public, so nobody turns up by chance, but you can bring someone, call them
	 * over or plan to meet there (canMeetAt).
	 */
	isPrivateRoom?: boolean;
	/** What a private room costs, paid once as you arrive (yours until you leave, nights included). */
	roomPrice?: number;
	/** Set where you can stay the night away from home: how fast sleep clears fatigue there (as homes' sleepQuality). */
	bedQuality?: number;
	/** What sort of place it is: how the travel picker groups and filters places. */
	kind: LocationKindId;
	/**
	 * Set on a character's own place (generated, `place:<id>`, see
	 * registerPlaces): whose home it is. Not on the city's authored places.
	 */
	ownerCharacterId?: number;
}

/**
 * Kinds of place, in the order the travel picker shows them. A new location
 * picks one of these; a new kind goes here (its place in the list is its order).
 */
export const LOCATION_KINDS = [
	{ id: 'home', label: 'Home' },
	{ id: 'food', label: 'Food & drink' },
	{ id: 'nightlife', label: 'Nightlife' },
	{ id: 'outdoors', label: 'Outdoors' },
	{ id: 'fitness', label: 'Fitness' },
	{ id: 'work', label: 'Work' },
	{ id: 'services', label: 'Services' },
	{ id: 'learning', label: 'Learning' }
] as const;

export type LocationKindId = (typeof LOCATION_KINDS)[number]['id'];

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
		isPublic: false,
		kind: 'home',
		atPhase: {
			morning: 'Grey morning light through the one window, the street below waking up: buses, shop shutters going up, someone calling to a dog.',
			afternoon: 'The sun has moved round to the window and warmed the room. The building is quiet; everyone else is out.',
			evening: 'The street lights come on below. Cooking smells drift up the stairwell and a television mutters through the wall.',
			night: 'Dark except for the streetlight on the ceiling. The building is asleep; now and then a car passes below.'
		}
	},
	{
		id: 'cafe',
		name: 'Corner Café',
		description:
			'A narrow café with steamed-up windows, mismatched chairs and a chalkboard menu nobody has updated in years. Regulars nurse one cup for hours.',
		hours: { open: 7, close: 19 },
		isPublic: true,
		kind: 'food',
		atPhase: {
			morning: 'The morning rush: a queue to the door, the milk steamer hissing non-stop, commuters grabbing cups to go.',
			afternoon: 'The lull. Half the tables taken by people with laptops and long-cold coffee; the staff wipe counters and talk among themselves.',
			evening: 'Closing up: chairs going up on the empty tables, the last pastries marked down, staff counting the till.',
			night: 'Closed. The lights are off, chairs stacked on tables, the street outside empty.'
		}
	},
	{
		id: 'park',
		name: 'City Park',
		description:
			'Gravel paths under old plane trees, a duck pond, and benches facing the water.',
		hours: null,
		isPublic: true,
		kind: 'outdoors',
		atPhase: {
			morning: 'Joggers on the gravel paths, dog walkers, mist still lifting off the pond.',
			afternoon: 'Busy and sunlit: families by the pond feeding the ducks, people sprawled on the grass, every bench taken.',
			evening: 'Emptying out. Long shadows, couples walking slowly, the lamps along the paths flickering on.',
			night: 'Dark and quiet. Pools of lamplight on the paths, the pond black, the odd lone figure on a bench.'
		}
	},
	{
		id: 'office',
		name: 'The Office',
		description:
			'An open-plan floor of desks and humming monitors on the sixth storey of a glass tower. Someone always has a meeting.',
		hours: { open: 8, close: 18 },
		isPublic: true,
		kind: 'work',
		atPhase: {
			morning: 'The day starting: people arriving with coffee, logging in, the first meetings filling the glass rooms.',
			afternoon: 'Heads down. Keyboards, phones, the post-lunch slump; someone has brought in cake.',
			evening: 'Closed for the day. Most lights off, the cleaners working their way along the rows of desks.',
			night: 'Closed. The floor is dark and silent; only the city lights through the glass.'
		}
	},
	{
		id: 'bar',
		name: 'The Low Light',
		description:
			'A dim basement bar with a long wooden counter, a jukebox stuck on old records, and booths in the back for people who want to talk.',
		hours: { open: 18, close: 2 },
		isPublic: true,
		kind: 'nightlife',
		atPhase: {
			morning: 'Closed. The shutter is down; inside, upturned stools and the smell of last night.',
			afternoon: 'Closed. Someone is restocking behind the counter; the doors open at six.',
			evening: 'Filling up: after-work drinks at the counter, the jukebox low, the booths still free.',
			night: 'Loud and crowded: the jukebox turned up, every booth full, people shouting orders over each other.'
		}
	},
	{
		id: 'club',
		name: 'The Brass Monkey',
		description:
			'A night club: a dark dance floor under a rig of coloured lights, a DJ booth at one end, a long bar along the side, a few booths and tables round the edge, and a bouncer at the door.',
		hours: { open: 21, close: 4 },
		isPublic: true,
		kind: 'nightlife',
		atPhase: {
			morning: 'Closed. The doors are locked; inside, the cleaners sweep a sticky floor under the plain white work lights.',
			afternoon: 'Closed. The bar staff restock the fridges under the work lights while someone tests the sound system.',
			evening: 'Doors open at nine: a queue along the pavement, the bouncer checking IDs, inside the floor still half-empty while the DJ warms up.',
			night: 'Packed and deafening: the dance floor heaving under the lights, the bar three deep, people shouting into each other\'s ears.'
		}
	},
	{
		id: 'gym',
		name: 'City Gym',
		description:
			'A 24-hour gym on the first floor above a supermarket: rows of treadmills facing tall windows onto the street, a free-weights area along a mirrored wall, racks and benches, and a front desk by the stairs.',
		hours: null,
		isPublic: true,
		kind: 'fitness',
		atPhase: {
			morning: 'Early risers before work: every treadmill running, people waiting for the squat racks, gym bags and coffee cups by the desk.',
			afternoon: 'Quiet: a few regulars working through their sets, a personal trainer with a client, sunlight across the treadmills.',
			evening: 'The after-work rush: every rack and bench taken, music up, the windows dark and full of reflections.',
			night: 'Nearly empty under the fluorescent lights: one or two late lifters with headphones in, the desk unstaffed, the street outside asleep.'
		}
	},
	{
		id: 'ramen',
		name: 'Noodle Lantern',
		description:
			'A tiny ramen shop behind a split cloth curtain: a single wooden counter of a dozen stools facing the open kitchen, steam rising from the big stockpots, a paper lantern hanging over the door.',
		hours: { open: 10, close: 2 },
		isPublic: true,
		kind: 'food',
		atPhase: {
			morning: 'Just opened: the curtain freshly hung, cool morning light, a couple of early customers at the counter while the cook rolls out the first noodles of the day.',
			afternoon: 'The lunch crowd: office workers elbow to elbow at the counter, slurping fast, a short queue waiting by the door.',
			evening: 'Warm and busy: the lantern lit outside, every stool taken, bowls passed over the counter through clouds of steam.',
			night: 'The late crowd: a few night owls and people on their way home from the bars, hunched over bowls, the cook leaning on the counter chatting.'
		}
	},
	// The housing ladder (homes.ts): only the one you live in is on the map.
	{
		id: 'home-onebed',
		name: 'One-Bedroom Flat',
		description:
			'A second-floor flat in a brick terrace: a bedroom with a door that shuts, a living room with a worn sofa, and a narrow kitchen with a proper stove.',
		hours: null,
		isPublic: false,
		kind: 'home',
		atPhase: {
			morning: 'Sun through the kitchen window, the kettle ticking as it cools, the neighbours\' kids thumping down the stairs to school.',
			afternoon: 'Quiet. A square of light crawls across the living-room floor; the street outside is half asleep.',
			evening: 'The lamps on, something simmering on the stove, a radio playing low in the flat below.',
			night: 'Dark and still. The fridge hums; a late bus sighs past outside.'
		}
	},
	{
		id: 'home-loft',
		name: 'Riverside Loft',
		description:
			'A converted warehouse loft: exposed brick, steel beams, tall factory windows over the river, an open kitchen with an island, and a big corner sofa made for company.',
		hours: null,
		isPublic: false,
		kind: 'home',
		atPhase: {
			morning: 'Pale light off the river fills the whole space; boats sound their horns somewhere downstream.',
			afternoon: 'Bright and warm, sunlight striping the floorboards through the tall windows.',
			evening: 'The river turns gold then dark; string lights along the beams, the city starting to glitter across the water.',
			night: 'The windows full of reflected city lights, the river black below, the loft lit by one lamp.'
		}
	},
	{
		id: 'home-townhouse',
		name: 'Townhouse',
		description:
			'A narrow three-storey townhouse on a tree-lined street: a living room with a fireplace, a study lined with shelves, a home gym in the basement, and a small garden out back.',
		hours: null,
		isPublic: false,
		kind: 'home',
		atPhase: {
			morning: 'Birdsong from the garden, light through the tall front windows, the street outside clean and quiet.',
			afternoon: 'Peaceful. Leaves moving outside the study window, the house warm and still.',
			evening: 'A fire in the grate, the street lamps glowing through the trees, neighbours walking dogs past the railings.',
			night: 'The house asleep around you, floorboards creaking as it cools, the street empty.'
		}
	},
	{
		id: 'home-penthouse',
		name: 'Skyline Penthouse',
		description:
			'The top floor of the tallest tower in the city: floor-to-ceiling glass on every side, a sunken lounge, a marble kitchen, a private gym and study, and a rooftop terrace with a pool.',
		hours: null,
		isPublic: false,
		kind: 'home',
		atPhase: {
			morning: 'Sunrise over the whole city, the glass glowing gold, the streets far below just starting to move.',
			afternoon: 'Blue sky all round, the pool on the terrace glittering, the city spread out like a map.',
			evening: 'The city lights coming on below as the sky turns violet; the terrace lit with lanterns.',
			night: 'A sea of lights in every direction, the penthouse dim and quiet above it all.'
		}
	},
	{
		id: 'realty',
		name: 'Keystone Realty',
		description:
			'A bright estate agent\'s office on the high street: listings in the window, glass desks, a coffee machine, and agents in sharp suits who smile a lot.',
		hours: { open: 9, close: 18 },
		isPublic: true,
		kind: 'services',
		atPhase: {
			morning: 'Agents on the phone, a couple being shown floor plans, the coffee machine gurgling.',
			afternoon: 'Busy: viewings coming and going, keys on hooks, someone signing a lease at the corner desk.',
			evening: 'Closed. The listings in the window still lit, the desks empty behind the glass.',
			night: 'Closed. The street dark, only the window display glowing.'
		}
	},

	{
		id: 'market',
		name: 'FreshWay Supermarket',
		description:
			'The supermarket on the ground floor under City Gym: bright aisles of fresh produce, a bakery counter, chiller cabinets humming along the back wall, and self-checkouts by the doors.',
		hours: { open: 7, close: 23 },
		isPublic: true,
		kind: 'food',
		atPhase: {
			morning: 'Staff restocking the shelves, the smell of fresh bread from the bakery, a few early shoppers with baskets.',
			afternoon: 'Steady trade: parents with trolleys, someone hunting for the right avocado, a queue at the self-checkouts.',
			evening: 'The after-work rush: people grabbing dinner on the way home, yellow reduced stickers going on in the chiller aisle.',
			night: 'Closed until morning. The aisles half-lit behind the glass doors, a cleaner pushing a floor polisher.'
		}
	},
	{
		id: 'college',
		name: 'Riverside Community College',
		description:
			'A red-brick college by the river: corridors of classrooms, an art studio with easels, a computer lab, a teaching kitchen, and a noticeboard crowded with flyers for night classes.',
		hours: { open: 12, close: 22 },
		isPublic: true,
		kind: 'learning',
		atPhase: {
			morning: 'Closed to the public until noon. Day students cut across the lawn; the night-class office is still locked.',
			afternoon: 'Students drifting between buildings, the café in the foyer busy, a weekend class setting up in the teaching kitchen.',
			evening: 'Night classes in session: lit windows down every corridor, adults with folders and coffee, the hum of a lecture through a door.',
			night: 'Closed. The car park empty, the buildings dark but for a security light over the doors.'
		}
	},

	{
		id: 'wheels',
		name: 'Wheels & Deals',
		description:
			'A motor and cycle dealer on the ring road: bikes hung in rows from the ceiling, a line of mopeds by the door, a forecourt of used cars with prices on the windscreens, and a salesman who calls everyone "boss".',
		hours: { open: 9, close: 18 },
		isPublic: true,
		kind: 'services',
		atPhase: {
			morning: 'Just opened: the roller door up, a mechanic pumping tyres, the salesman polishing a windscreen with his sleeve.',
			afternoon: 'Customers kicking tyres on the forecourt, a test ride wobbling round the car park, the smell of oil and new rubber.',
			evening: 'Closed. The forecourt chained off, the cars dark under the security lights.',
			night: 'Closed. Shutters down, a guard dog asleep by the gate.'
		}
	},
	{
		id: 'boutique',
		name: 'Thread & Needle',
		description:
			'A clothing store over two floors: racks of everyday basics downstairs, a mezzanine of suits and evening wear upstairs, a wall of mirrors and curtained fitting rooms, and staff who notice what you\'re wearing.',
		hours: { open: 10, close: 20 },
		isPublic: true,
		kind: 'services',
		atPhase: {
			morning: 'Quiet: staff folding sweaters and steaming shirts, music low, the odd early shopper browsing the sale rail.',
			afternoon: 'Busy: shoppers with bags on their arms, a queue for the fitting rooms, the tills beeping.',
			evening: 'The last shoppers at the tills before closing at eight, staff tidying the racks and turning the mannequins\' lights on in the window.',
			night: 'Closed. The street empty, only the window display glowing.'
		}
	},
	{
		id: 'electronics',
		name: 'Circuit & Byte',
		description:
			'A small independent computer shop in a narrow shopfront: a few laptops and towers on display by the window, shelves crammed with parts and cables, a counter with a cluttered repair bench behind it, and one or two staff who can talk about graphics cards for an hour.',
		hours: { open: 10, close: 20 },
		isPublic: true,
		kind: 'services',
		atPhase: {
			morning: 'Just opened: the owner wiping fingerprints off the display laptops, the demo machines booting up, a delivery of boxes stacked behind the counter.',
			afternoon: 'Busy for its size: a student comparing the two laptops in the window, someone testing every keyboard on the shelf, a short queue at the repair counter.',
			evening: 'Winding down before closing at eight: the last customer at the counter, the owner powering off the display machines one by one.',
			night: 'Closed. Shutter down over the shopfront, every screen inside dark.'
		}
	},

	{
		id: 'casino',
		name: 'The Gilded Ace',
		description:
			'A casino downtown behind a gold-lit facade: rows of chiming slot machines, a roulette wheel under a chandelier, green-felt blackjack tables with dealers in waistcoats, a cocktail bar, and no clocks on the walls.',
		hours: { open: 20, close: 6 },
		isPublic: true,
		kind: 'nightlife',
		atPhase: {
			morning: 'Closed. The doors are locked; inside, the cleaners vacuum the carpet between dark, silent slot machines under plain work lights.',
			afternoon: 'Closed. Staff count chips at the cage and polish the tables; the doors open at eight.',
			evening: 'Just opened and filling up: well-dressed couples at the roulette wheel, the slots chiming, the first big bets of the night.',
			night: 'In full swing: crowds three deep round the roulette wheel, whoops from a lucky streak at the slots, high rollers hunched over the blackjack tables, cocktails everywhere.'
		}
	},

	{
		id: 'fightclub',
		name: 'The Cold Store',
		description:
			'A fight club in the basement of an old meat-packing house by the docks: white-tiled walls gone yellow, a square of canvas roped off under one hanging lamp, heavy bags on the old meat hooks, a doorman who asks nothing, and a chalkboard with ten names on it.',
		hours: { open: 14, close: 4 },
		isPublic: true,
		kind: 'fitness',
		atPhase: {
			morning: 'Closed. The steel door is chained; inside, the canvas is hosed down and drying under the one lamp.',
			afternoon: 'Training hours: a few fighters working the bags, chains creaking, someone skipping rope by the drains, the ring free for sparring.',
			evening: 'Filling up for the fights: people shaking off the cold on the stairs, money changing hands under the chalkboard, the first names called.',
			night: 'Packed to the tiles and roaring: the crowd pressed up against the ropes, the lamp swinging, two people in the ring and everyone else shouting at them.'
		}
	},

	{
		id: 'station',
		name: 'Central Precinct',
		description:
			'The city police station: a squat concrete block with a blue lamp over the steps, a front desk behind scratched plexiglass, plastic chairs bolted in a row, wanted posters on a corkboard, and the holding cells somewhere down the corridor behind a buzzing door.',
		hours: null,
		isPublic: true,
		kind: 'services',
		atPhase: {
			morning: 'The night shift hands over to the day: tired officers with coffee, last night\'s arrests being released one by one through the buzzing door, blinking at the daylight.',
			afternoon: 'Steady and dull: people reporting stolen bikes at the desk, a phone that never stops ringing, an officer typing with two fingers.',
			evening: 'Getting busier: a pair of officers bringing someone in, raised voices at the desk, the strip lights already harsh against the dark windows.',
			night: 'The loud hours: drunks sleeping it off in the cells, a sergeant filling in paperwork, the radio crackling with calls from the club district.'
		}
	},

	{
		id: 'lovehotel',
		name: 'Moonlight Love Hotel',
		description:
			'A love hotel on a side street behind the clubs, rooms by the hour or the night, where nobody at the desk ever sees your face. Your room is on the third floor: a big round bed with too many pillows, a pink neon heart on the wall above it, a mirrored ceiling, a deep bathtub behind a glass wall, a dial that changes the colour of the lights, and a door that locks.',
		hours: null,
		isPublic: false,
		isPrivateRoom: true,
		roomPrice: 60,
		bedQuality: 1.1,
		kind: 'nightlife',
		atPhase: {
			morning: 'Pale daylight round the edges of the curtain makes the neon look tired. The hotel is hushed: a cleaner\'s cart squeaks somewhere down the corridor, and nobody knocks.',
			afternoon: 'The curtain keeps most of the sun out and the room is dim, warm and pink. The street is far away; the only sound is the hum of the minibar.',
			evening: 'Dusk behind the curtain, the signs of the side street coming on one by one, the neon heart glowing over the bed. Soft music from a speaker nobody can find.',
			night: 'The lights are down to pink and violet, neon from the street striping the curtain. The walls are thick, the door is locked, and nobody will come by until check-out.'
		}
	},

	{
		id: 'karaoke',
		name: 'Echo Karaoke Box',
		description:
			'A karaoke place up a narrow staircase, all private rooms rented by the hour. Yours is a small soundproof box: a wraparound vinyl sofa, a low table with two microphones, a tambourine and a song tablet, a big screen on the wall, a little mirror ball, one narrow window over the street, and a phone on the wall for ordering drinks.',
		hours: { open: 12, close: 5 },
		isPublic: false,
		isPrivateRoom: true,
		roomPrice: 20,
		kind: 'nightlife',
		atPhase: {
			morning: 'Closed. The screen is off and the plain ceiling light is on; the table is wiped down, the microphones are back in their stand, and grey daylight comes through the narrow window.',
			afternoon: 'Cheap hours, and hardly anyone else in the building. Sunlight through the narrow window washes out the screen, and the mirror ball throws slow dots round the walls.',
			evening: 'The window has gone blue with dusk and the coloured lights have taken over. Now and then a thump of bass through the wall from another box, then nothing: the door seals everything in.',
			night: 'Dark except for the screen, the coloured lights and the mirror ball. With the door shut nobody can hear a thing you sing or say, and the last trains are long gone.'
		}
	},

	{
		id: 'cinema',
		name: 'The Velvet Room',
		description:
			'A private screening room on the top floor of an old picture house, hired by the film: one wide velvet sofa with blankets facing a proper cinema screen, deep red walls with brass lamps, a projector humming behind a little window, a popcorn machine in the corner, and a shelf of films to choose from. The door closes behind you, and nobody else has a ticket.',
		hours: { open: 12, close: 2 },
		isPublic: false,
		isPrivateRoom: true,
		roomPrice: 35,
		kind: 'nightlife',
		atPhase: {
			morning: 'Closed. The house lights are up and the heavy curtain is pulled back from the one tall window; the screen is blank, the blankets are folded, and dust turns in the daylight.',
			afternoon: 'The curtain is drawn over the tall window, with one thin blade of sun getting past it. The brass lamps are low, the popcorn is warm, and the screen is waiting for a film.',
			evening: 'Dusk shows at the edge of the curtain. The lamps are dimmed to embers, and the light of the screen moves over the red walls and the empty half of the sofa.',
			night: 'The room is dark except for the screen, the beam above your head and the moon in the tall window. The rest of the picture house has gone home; only the projector keeps you company.'
		}
	},

];

/**
 * Characters' own places (generated per life, `character_places`), known by
 * id beside the authored LOCATIONS. The server registers every one at start
 * and each new one as it's made; the client registers the active life's from
 * the root layout's data. Unknown ids still fall back to the apartment.
 */
const generatedPlaces = new Map<string, Location>();

export function registerPlaces(places: readonly Location[]): void {
	for (const place of places) generatedPlaces.set(place.id, place);
}

export function getLocation(id: string): Location {
	return LOCATIONS.find((l) => l.id === id) ?? generatedPlaces.get(id) ?? LOCATIONS[0];
}

export function isKnownLocation(id: string): boolean {
	return LOCATIONS.some((l) => l.id === id) || generatedPlaces.has(id);
}

/** Whether you can call someone over or plan a meetup here: public places and private rooms. */
export function canMeetAt(location: Location): boolean {
	return location.isPublic || location.isPrivateRoom === true;
}

/** Whether a location is open at a given hour. Handles hours past midnight. */
export function isOpenAt(location: Location, hour: number): boolean {
	if (!location.hours) return true;
	const { open, close } = location.hours;
	if (open === close) return true;
	return open < close ? hour >= open && hour < close : hour >= open || hour < close;
}

/**
 * Whether a location stays open for `minutes` from `hour:minute`: open at
 * every hour the time touches, the last one included (judged on the hour, like
 * travel). Ending exactly at closing time counts as being there when it shuts.
 */
export function openThrough(location: Location, hour: number, minute: number, minutes: number): boolean {
	const start = hour * 60 + minute;
	for (let t = start; t <= start + minutes; t = (Math.floor(t / 60) + 1) * 60) {
		if (!isOpenAt(location, Math.floor(t / 60) % 24)) return false;
	}
	return true;
}

/** What a place is like at a given hour (its phase's text). */
export function placeAt(location: Location, hour: number): string {
	return location.atPhase[phaseAt(hour).id];
}

/**
 * The place's art at a given hour: one image per location and phase, made with
 * scripts/gen_scene.py and published by scripts/publish_scenes.py. A new
 * location needs its four images there too. Null for a character's own place:
 * those are text only, for now.
 */
export function sceneImage(location: Location, hour: number): string | null {
	if (location.ownerCharacterId !== undefined) return null;
	return `/scenes/${location.id}_${phaseAt(hour).id}.webp`;
}

/** "07:00–19:00", or "Always open". */
export function hoursLabel(location: Location): string {
	if (!location.hours) return 'Always open';
	const pad = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
	return `${pad(location.hours.open)}–${pad(location.hours.close)}`;
}

/**
 * Homes on the housing ladder (homes.ts) are city locations too, but only the
 * one you live in is a place you can go. The rest are listings at the estate
 * agent.
 */
export function isOthersHome(location: Location, homeId: string | null | undefined): boolean {
	return location.kind === 'home' && location.ownerCharacterId === undefined && location.id !== homeId;
}

/**
 * Where you can travel to from `hereId`: the city's places minus homes that
 * aren't yours, plus someone's own places you're invited to.
 */
export function destinations(hereId: string, homeId: string | null | undefined, invited: readonly Location[] = []): Location[] {
	return [...LOCATIONS.filter((l) => !isOthersHome(l, homeId)), ...invited].filter((l) => l.id !== hereId);
}
