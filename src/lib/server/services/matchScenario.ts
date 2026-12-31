import { db } from '../db';
import { contacts, conversations } from '../db/schema';
import { and, eq, lt } from 'drizzle-orm';
import { DATING_APP_NAME, SOCIAL_APP_NAME, isAppMatch, isLensContact } from '$lib/game/apps';
import { isWrongNumberContact } from '$lib/game/unknownNumbers';
import { isWebContact } from '$lib/game/web';

/**
 * Scenario lines for people you matched with on Spark (datingService): kept
 * apart from datingService so textService and sceneService can read them
 * without an import cycle.
 */

/** Whether you've met them in person in this life (any encounter, not the text thread), before `beforeConversationId` if given. */
export async function metInPerson(gameId: number, characterId: number, beforeConversationId?: number): Promise<boolean> {
	const [met] = await db
		.select({ id: conversations.id })
		.from(conversations)
		.where(
			and(
				eq(conversations.gameId, gameId),
				eq(conversations.characterId, characterId),
				eq(conversations.isTextThread, false),
				beforeConversationId !== undefined ? lt(conversations.id, beforeConversationId) : undefined
			)
		)
		.limit(1);
	return !!met;
}

/** Which app you got their number on: 'spark', 'lens', 'wrong-number' (they texted you by mistake), 'missed' (they posted about you on Missed Connections), or null (met in person). */
async function metOnApp(gameId: number, characterId: number): Promise<'spark' | 'lens' | 'wrong-number' | 'missed' | null> {
	const [contact] = await db
		.select({ locationId: contacts.locationId })
		.from(contacts)
		.where(and(eq(contacts.gameId, gameId), eq(contacts.characterId, characterId)))
		.limit(1);
	if (!contact) return null;
	if (isAppMatch(contact.locationId)) return 'spark';
	if (isLensContact(contact.locationId)) return 'lens';
	if (isWrongNumberContact(contact.locationId)) return 'wrong-number';
	if (isWebContact(contact.locationId)) return 'missed';
	return null;
}

/**
 * For an encounter (`sceneService.buildScenario`): if you matched on the app
 * and this is the first time in person, say so; a planned meetup is the first
 * date. Null otherwise.
 */
export async function firstDateLine(
	game: { id: number; encounterApproach: string | null },
	character: { id: number; name: string },
	userName: string,
	conversationId?: number
): Promise<string | null> {
	const app = await metOnApp(game.id, character.id);
	if (!app) return null;
	if (await metInPerson(game.id, character.id, conversationId)) return null;
	// Texted the wrong number and got talking: the first time face to face
	if (app === 'wrong-number') {
		return `${character.name} once texted ${userName}'s number by mistake and the two of them got talking, but this is the first time they've met in person: they only know each other from their texts.`;
	}
	// Saw you somewhere, wrote about it online, and you answered
	if (app === 'missed') {
		return `${character.name} once noticed ${userName} somewhere in the city without speaking, posted about it on Missed Connections, a website, and ${userName} answered. This is the first time they've really met: until now they've only texted.`;
	}
	// Got talking on the social app: not a date, just the first time face to face
	if (app === 'lens') {
		return `${userName} and ${character.name} follow each other on ${SOCIAL_APP_NAME}, a social app, and got talking there, but this is the first time they've met in person: they only know each other from their posts and their texts.`;
	}
	const dating = `${DATING_APP_NAME}, a dating app`;
	return game.encounterApproach === 'planned'
		? `This is ${userName} and ${character.name}'s first date. They matched on ${dating}, and until now they've only texted: it's the first time they've met in person, so they only know each other from their profiles and the texts.`
		: `${userName} and ${character.name} matched on ${dating} and have texted, but this is the first time they've met in person.`;
}
