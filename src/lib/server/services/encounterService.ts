import { db } from '../db';
import { characters, contacts, conversations, games, users } from '../db/schema';
import type { Game } from '../db/schema';
import { and, eq, lt } from 'drizzle-orm';
import { GameActionError } from './gameActionError';
import { memoryService } from './memoryService';
import { canMeetAt, getLocation } from '$lib/game/city';
import { encounterChanceMultiplier } from '$lib/game/events';
import { getMeal } from '$lib/game/meals';
import { getJob } from '$lib/game/jobs';
import { getHustle } from '$lib/game/hustles';
import { meetupOf, meetupOver, minutesUntilMeetup } from '$lib/game/meetups';
import { peopleService } from './peopleService';
import { officeRole } from './officeCast';
import { roommateService } from './roommateService';
import { situationsAt } from '$lib/game/situations';

/**
 * Chance that arriving somewhere public, waiting there, or finishing a shift
 * there turns up someone. Tuned by feel; one place to change it.
 */
export const ENCOUNTER_CHANCE = 0.33;

/** Of those encounters, the share where they come over to you rather than you to them. */
export const CHARACTER_APPROACH_CHANCE = 0.5;

/**
 * Of chance encounters at a place with situations (situations.ts), the share
 * where nobody makes a move: the place throws you together (a queue, the last
 * gym machine). The rest split by CHARACTER_APPROACH_CHANCE as before.
 */
export const SITUATION_CHANCE = 0.4;

/**
 * Who made the move: you spotted them ('player'), they came over ('character'),
 * nobody did and the place put you side by side ('situation:<id>', see
 * situations.ts), you called them over and they came to meet you ('called'),
 * they stayed the night at your place ('stayed'), or you'd planned to meet here
 * by text ('planned').
 */
export type EncounterApproach = 'player' | 'character' | `situation:${string}` | 'called' | 'stayed' | 'planned';

/** How a chance encounter (a coworker, a regular, anyone) happens at a place and hour. */
export function rollApproach(locationId: string, hour: number): EncounterApproach {
	const situations = situationsAt(locationId, hour);
	if (situations.length > 0 && Math.random() < SITUATION_CHANCE) {
		return `situation:${situations[Math.floor(Math.random() * situations.length)].id}`;
	}
	return Math.random() < CHARACTER_APPROACH_CHANCE ? 'character' : 'player';
}

/**
 * What you were doing when the encounter rolled, stored with it
 * (`games.encounterActivity`) so the scenario can say it: the narrator, the
 * character and the World panel all read it. Meals and jobs carry their id, so
 * renaming one doesn't strand the stored text.
 */
export type EncounterActivity = 'arrived' | 'waited' | 'gambled' | 'gambled:online' | `ate:${string}` | `worked:${string}` | `hustled:${string}` | `managed:${string}`;

/** The scenario's line for an activity, or null for none (encounters from before it was recorded). */
export function activityLine(activity: string | null, userName: string): string | null {
	if (!activity) return null;
	const [kind, id] = activity.split(':');
	switch (kind) {
		case 'arrived':
			return `${userName} has just arrived here.`;
		case 'waited':
			return `${userName} has been here a while, passing the time.`;
		case 'gambled':
			// At the casino's tables, or on the casino app on their phone
			return id === 'online'
				? `${userName} has been here a while, playing casino games on their phone.`
				: `${userName} has been playing at the tables here for a while.`;
		case 'ate': {
			const meal = id ? getMeal(id) : null;
			return `${userName} has just finished eating here${meal ? ` (${meal.name.toLowerCase()})` : ''}.`;
		}
		case 'worked': {
			const job = id ? getJob(id) : null;
			return job
				? `${userName} has just finished a shift here as ${/^[aeiou]/i.test(job.title) ? 'an' : 'a'} ${job.title.toLowerCase()}.`
				: `${userName} has just finished a shift here.`;
		}
		case 'hustled': {
			// A side hustle (courier run, busking)
			const hustle = id ? getHustle(id) : null;
			return hustle ? `${userName} ${hustle.activity}.` : null;
		}
		case 'managed':
			// Running a business you own (business)
			return `${userName} owns this place and has been working here for a few hours, running things.`;
		default:
			return null;
	}
}

/** The encounter columns, all cleared: what every clock-moving action that doesn't roll sets. */
export const NO_ENCOUNTER = {
	encounterCharacterId: null,
	encounterApproach: null,
	encounterActivity: null,
	encounterConversationId: null
} as const;

export interface Encounter {
	characterId: number;
	/**
	 * Null while they're a stranger: with `users.anonymousStrangers` on, you don't
	 * know someone's name or face until you've engaged them once in this life.
	 * Neither is sent to the page then, so they can't be read out of the page data.
	 */
	name: string | null;
	/** Null with no portrait, and while they're a stranger. */
	image: string | null;
	/** 'player': you spot them. 'character': they come over to you. 'situation:<id>': the place puts you side by side. 'called': you asked them over. 'stayed': they spent the night. 'planned': a meetup you planned by text. */
	approach: EncounterApproach;
}

/**
 * Random encounters: people you run into in public places. Always optional —
 * an encounter is shown, never forced; ignoring one costs nothing.
 *
 * An encounter belongs to a moment. Every action that moves the clock clears
 * the old one (they've moved on); arriving, waiting and working then roll for a
 * new one. It's stored on the game so a page reload can't re-roll it.
 */
class EncounterService {
	/**
	 * Roll for an encounter at a location: the encounter columns to set, either
	 * someone (and who made the move) or nobody. Never rolls at private places,
	 * and needs someone in the library. `activity` is what you were doing; `at`
	 * is when the action ends. A meetup planned here that's on at `at` comes
	 * first, and isn't left to chance.
	 */
	async roll(
		userId: number,
		gameId: number,
		locationId: string,
		activity: EncounterActivity,
		at: { day: number; hour: number; minute: number }
	) {
		const place = getLocation(locationId);
		// Your home: only your roommate, who's often in (goals: homeLife.ts)
		const roommate = await roommateService.atHome(gameId, locationId, activity, CHARACTER_APPROACH_CHANCE);
		if (roommate) return roommate;
		// Someone's own place or a private room: only by plan; nobody turns up by chance
		if (!canMeetAt(place) && place.ownerCharacterId === undefined) return NO_ENCOUNTER;
		// Arriving, waiting or eating somewhere public counts as a visit (regulars)
		await peopleService.visit({ id: gameId }, locationId, activity, at);
		const meetup = await this.meetupHere(gameId, locationId, activity, at);
		if (meetup) return meetup;
		if (!place.isPublic) return NO_ENCOUNTER;
		// People from your routine first: a coworker after your shift, the place's regular in their hours
		const tied = await peopleService.tiedHere(userId, gameId, locationId, activity, at);
		if (tied !== null) {
			return {
				encounterCharacterId: tied,
				encounterApproach: rollApproach(locationId, at.hour),
				encounterActivity: activity,
				encounterConversationId: null
			};
		}
		// Otherwise anyone in the library, by chance
		if (Math.random() >= ENCOUNTER_CHANCE * encounterChanceMultiplier(gameId, locationId, at.day, at.hour)) return NO_ENCOUNTER;

		const pool = await db
			.select({ id: characters.id })
			.from(characters)
			.where(eq(characters.userId, userId));
		if (pool.length === 0) return NO_ENCOUNTER;

		const approach = rollApproach(locationId, at.hour);
		return {
			encounterCharacterId: pool[Math.floor(Math.random() * pool.length)].id,
			encounterApproach: approach,
			encounterActivity: activity,
			encounterConversationId: null
		};
	}

	/**
	 * Someone you planned to meet here who's waiting at `at` (from the hour for
	 * MEETUP_WAIT_HOURS): their encounter columns, approach 'planned'. The plan
	 * is done with once they're here. The earliest if there are several.
	 */
	private async meetupHere(
		gameId: number,
		locationId: string,
		activity: EncounterActivity,
		at: { day: number; hour: number; minute: number }
	) {
		const planned = await db
			.select()
			.from(contacts)
			.where(and(eq(contacts.gameId, gameId), eq(contacts.meetupLocationId, locationId)));
		const due = planned
			.map((contact) => ({ contact, meetup: meetupOf(contact) }))
			.filter(({ meetup }) => meetup && minutesUntilMeetup(meetup, at) <= 0 && !meetupOver(meetup, at))
			// Started longest ago first
			.sort((a, b) => minutesUntilMeetup(a.meetup!, at) - minutesUntilMeetup(b.meetup!, at))
			.at(0);
		if (!due) return null;
		await db
			.update(contacts)
			.set({ meetupLocationId: null, meetupDay: null, meetupHour: null })
			.where(eq(contacts.id, due.contact.id));
		// Turning up counts (and finishes a "come to my thing" favour)
		const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
		if (game) await peopleService.meetupKept(game, due.contact.characterId);
		return {
			encounterCharacterId: due.contact.characterId,
			encounterApproach: 'planned' as const,
			encounterActivity: activity,
			encounterConversationId: null
		};
	}

	/** Who you've run into right now, if anyone. */
	async getCurrent(game: Game, userId: number): Promise<Encounter | null> {
		const encounterCharacterId = game.encounterCharacterId;
		if (encounterCharacterId === null) return null;
		const [character] = await db
			.select({
				id: characters.id,
				name: characters.name,
				imageData: characters.imageData,
				thumbnailData: characters.thumbnailData
			})
			.from(characters)
			.where(and(eq(characters.id, encounterCharacterId), eq(characters.userId, userId)))
			.limit(1);
		if (!character) return null;
		// A stranger is shown as nobody in particular: no name and no picture
		const stranger = await this.isStranger(game, userId, character.id);
		return {
			characterId: character.id,
			name: stranger ? null : character.name,
			image: stranger ? null : character.imageData || character.thumbnailData,
			approach: game.encounterApproach ?? 'player'
		};
	}

	/**
	 * Whether you've yet to meet them in this life — only when the player has
	 * anonymous strangers on. Meeting means engaging: any encounter conversation
	 * with them in this game, so a new life starts with everyone a stranger again.
	 * The people at the office (office.ts) were introduced on your first day.
	 */
	async isStranger(game: Game, userId: number, characterId: number): Promise<boolean> {
		const [user] = await db
			.select({ anonymous: users.anonymousStrangers })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		if (!user?.anonymous) return false;

		return !(await this.hasMet(game.id, characterId)) && !(await officeRole(game.id, characterId));
	}

	/**
	 * Whether you've engaged them before in this life: any encounter conversation
	 * with them in this game. Pass `beforeConversationId` to ask about the time
	 * before that encounter, so the current one doesn't count as having met.
	 */
	async hasMet(gameId: number, characterId: number, beforeConversationId?: number): Promise<boolean> {
		const [met] = await db
			.select({ id: conversations.id })
			.from(conversations)
			.where(
				and(
					eq(conversations.gameId, gameId),
					eq(conversations.characterId, characterId),
					beforeConversationId !== undefined ? lt(conversations.id, beforeConversationId) : undefined
				)
			)
			.limit(1);
		return !!met;
	}

	/** Walk on by. Takes no time. */
	async dismiss(gameId: number, userId: number) {
		const [game] = await db
			.select()
			.from(games)
			.where(and(eq(games.id, gameId), eq(games.userId, userId)))
			.limit(1);
		if (!game) return null;
		if (game.encounterCharacterId === null) {
			throw new GameActionError("There's nobody here to ignore", 400);
		}

		const [updated] = await db
			.update(games)
			.set({ ...NO_ENCOUNTER, updatedAt: new Date() })
			.where(eq(games.id, gameId))
			.returning();
		// Any encounter that just ended can now be remembered (in the background)
		memoryService.summariseEnded(gameId, userId);
		return updated;
	}
}

export const encounterService = new EncounterService();
