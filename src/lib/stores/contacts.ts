import type { BlockedListItem, ContactListItem } from '$lib/server/services/contactService';
import type { UnknownListItem } from '$lib/game/unknownNumbers';

// The sidebar's Phone view, kept across navigation so it shows at once while
// it refetches (as the encounters store does).

export type { ContactListItem };

export interface ContactList {
	/** False with no active life. */
	hasLife: boolean;
	contacts: ContactListItem[];
	/** Threads with numbers you don't have (wrong numbers, scammers). */
	unknown?: UnknownListItem[];
	/** People you've blocked, to unblock. */
	blocked?: BlockedListItem[];
}

let cache: ContactList = { hasLife: true, contacts: [] };

export function getContactsCache(): ContactList {
	return cache;
}

export function setContactsCache(list: ContactList): void {
	cache = list;
}
