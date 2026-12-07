import type { EncounterListItem } from '$lib/server/services/sceneService';

// Module-level state that persists across navigation (client-side only), so
// the sidebar can show the last list at once while it refetches.
//
// Unlike Tenants' scenes cache it's refetched on every page: the clock moves
// on many pages (ending encounters, writing summaries) without an event the
// layout could listen for.

export type { EncounterListItem };

export interface EncounterList {
	/** The active life's current day; null with no active life. */
	day: number | null;
	encounters: EncounterListItem[];
}

let cache: EncounterList = { day: null, encounters: [] };

export function getEncountersCache(): EncounterList {
	return cache;
}

export function setEncountersCache(list: EncounterList): void {
	cache = list;
}
