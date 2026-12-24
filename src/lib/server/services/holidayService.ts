import { db } from '../db';
import { contacts } from '../db/schema';
import { and, desc, eq, gte, ne } from 'drizzle-orm';
import type { Game } from '../db/schema';
import { lifeService, registerCatchUp } from './lifeService';
import { textService } from './textService';
import { getLocation } from '$lib/game/city';
import { hourLabel } from '$lib/game/clock';
import { HOLIDAY_EVENTS } from '$lib/game/events';
import { holidayOn, type HolidayId } from '$lib/game/holidays';
import { RELATIONSHIP_LEVELS } from '$lib/game/people';

/** What's on for a holiday: "Costume Party at The Brass Monkey from 21:00". */
function programme(id: HolidayId): string {
	return HOLIDAY_EVENTS.filter((e) => e.holiday === id)
		.map((e) => `${e.name} at ${getLocation(e.locationId).name} from ${hourLabel(e.start)}`)
		.join('; ');
}

/** Whoever you're closest to, from Acquaintance up, and not standing right here. */
async function closest(game: Game): Promise<number | null> {
	const [person] = await db
		.select({ characterId: contacts.characterId })
		.from(contacts)
		.where(
			and(
				eq(contacts.gameId, game.id),
				gte(contacts.relationship, RELATIONSHIP_LEVELS.find((l) => l.id === 'acquaintance')!.min),
				...(game.encounterCharacterId !== null ? [ne(contacts.characterId, game.encounterCharacterId)] : [])
			)
		)
		.orderBy(desc(contacts.relationship))
		.limit(1);
	return person?.characterId ?? null;
}

/**
 * On a holiday ($lib/game/holidays.ts): what's on goes in the feed, once, and
 * from its `textHour` whoever you're closest to texts you about it
 * (`text_holiday.txt`, in the background). Only on the day itself: a holiday
 * you slept through has no feed line. The text waits while you're talking to
 * someone, like every text out of the blue.
 */
registerCatchUp('holidays', async (game, userId) => {
	const holiday = holidayOn(game.day);
	if (!holiday) return;
	const set: Partial<Game> = {};
	if (game.holidayLoggedDay < game.day) {
		await lifeService.log(game, 'holiday', `It's ${holiday.name}. ${programme(holiday.id)}.`, 'good');
		set.holidayLoggedDay = game.day;
	}
	if (game.holidayTextedDay < game.day && game.hour >= holiday.textHour && game.encounterConversationId === null) {
		set.holidayTextedDay = game.day;
		const characterId = await closest(game);
		if (characterId !== null) {
			textService
				.textAbout(game, userId, characterId, 'text_holiday', { holiday: holiday.name, whats_on: programme(holiday.id) })
				.catch((error) => console.error('Failed to text about a holiday:', error));
		}
	}
	return set;
});
