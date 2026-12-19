import type { PhoneData } from '$lib/server/phoneData';

// What the phone last showed, kept across navigation so it's there at once
// while it's fetched again (as the encounters and contacts stores do).

let cache: PhoneData | null = null;

export function getPhoneCache(): PhoneData | null {
	return cache;
}

export function setPhoneCache(data: PhoneData | null): void {
	cache = data;
}
