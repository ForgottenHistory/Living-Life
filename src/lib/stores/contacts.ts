import type { ContactListItem } from '$lib/server/services/contactService';

// The sidebar's Phone view, kept across navigation so it shows at once while
// it refetches (as the encounters store does).

export type { ContactListItem };

export interface ContactList {
	/** False with no active life. */
	hasLife: boolean;
	contacts: ContactListItem[];
}

let cache: ContactList = { hasLife: true, contacts: [] };

export function getContactsCache(): ContactList {
	return cache;
}

export function setContactsCache(list: ContactList): void {
	cache = list;
}
