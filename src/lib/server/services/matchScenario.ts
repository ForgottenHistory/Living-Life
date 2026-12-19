import { db } from '../db';
import { contacts, conversations } from '../db/schema';
import { and, eq, lt } from 'drizzle-orm';
import { DATING_APP_NAME, isAppMatch } from '$lib/game/apps';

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

async function matched(gameId: number, characterId: number): Promise<boolean> {
	const [contact] = await db
		.select({ locationId: contacts.locationId })
		.from(contacts)
		.where(and(eq(contacts.gameId, gameId), eq(contacts.characterId, characterId)))
		.limit(1);
	return !!contact && isAppMatch(contact.locationId);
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
	if (!(await matched(game.id, character.id))) return null;
	if (await metInPerson(game.id, character.id, conversationId)) return null;
	const app = `${DATING_APP_NAME}, a dating app`;
	return game.encounterApproach === 'planned'
		? `This is ${userName} and ${character.name}'s first date. They matched on ${app}, and until now they've only texted: it's the first time they've met in person, so they only know each other from their profiles and the texts.`
		: `${userName} and ${character.name} matched on ${app} and have texted, but this is the first time they've met in person.`;
}
