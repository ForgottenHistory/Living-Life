/**
 * Meetups planned by text: you agree on a place and a time in the thread, then
 * record it (Plan a meetup). They'll be there from that hour for
 * MEETUP_WAIT_HOURS. Shared by client and server.
 */

import { canMeetAt, getLocation, isOpenAt, type Location } from './city';
import { MINUTES_PER_HOUR, hourLabel, minutesBetween, weekdayLabel } from './clock';

/** Hours they wait at the place before giving up on you. */
export const MEETUP_WAIT_HOURS = 1;

export interface Meetup {
	locationId: string;
	day: number;
	hour: number;
}

type Moment = { day: number; hour: number; minute: number };

/** A contact's planned meetup, or null (the three columns are set together). */
export function meetupOf(contact: {
	meetupLocationId: string | null;
	meetupDay: number | null;
	meetupHour: number | null;
}): Meetup | null {
	if (contact.meetupLocationId === null || contact.meetupDay === null || contact.meetupHour === null) return null;
	return { locationId: contact.meetupLocationId, day: contact.meetupDay, hour: contact.meetupHour };
}

/** Minutes from `now` until the meetup starts (negative once it has). */
export function minutesUntilMeetup(meetup: Meetup, now: Moment): number {
	return minutesBetween(now, { day: meetup.day, hour: meetup.hour, minute: 0 });
}

/** It's over: they've waited MEETUP_WAIT_HOURS and left. */
export function meetupOver(meetup: Meetup, now: Moment): boolean {
	return minutesUntilMeetup(meetup, now) <= -MEETUP_WAIT_HOURS * MINUTES_PER_HOUR;
}

/**
 * Why this can't be planned, or null if it can: a public place, a private room
 * or someone's own place, open at that hour, and later than now.
 */
export function meetupProblem(place: Location, day: number, hour: number, now: Moment): string | null {
	if (!canMeetAt(place) && place.ownerCharacterId === undefined) return `You can't meet at ${place.name}`;
	if (minutesUntilMeetup({ locationId: place.id, day, hour }, now) <= 0) return 'That time has already passed';
	if (!isOpenAt(place, hour)) return `${place.name} is closed at ${hourLabel(hour)}`;
	return null;
}

/** "today", "tomorrow" or the weekday, from `today`'s point of view. */
export function dayWord(day: number, today: number): string {
	if (day === today) return 'today';
	if (day === today + 1) return 'tomorrow';
	return weekdayLabel(day);
}

/** "Corner Café, tomorrow at 18:00" */
export function meetupLabel(meetup: Meetup, today: number): string {
	return `${getLocation(meetup.locationId).name}, ${dayWord(meetup.day, today)} at ${hourLabel(meetup.hour)}`;
}
