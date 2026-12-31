import { CITY_SITES } from './citySites';
import { ODD_SITES } from './oddSites';
import { ZERO_LINE_SITES } from './zeroLine';
import type { PageSource, Site } from './types';

/** Every authored site. A new one is only data: add it to one of the lists. */
export const SITES: readonly Site[] = [...CITY_SITES, ...ZERO_LINE_SITES, ...ODD_SITES];

const PAGES = new Map<string, PageSource>(SITES.flatMap((site) => Object.entries(site.pages).map(([path, source]) => [site.address + path, source] as const)));

export const authoredPage = (address: string): PageSource | null => PAGES.get(address) ?? null;

/** Whether an address belongs to an authored site, so its missing pages are missing rather than written. */
export const isAuthored = (address: string) => SITES.some((s) => address === s.address || address.startsWith(`${s.address}/`));

/** Pages written for you as you go there that have the snail on them. */
const WRITTEN_SNAILS = ['laststop.city/log', 'waitingroom.city/inside'];

/** Pages Norbert's snail is on. */
export const SNAILS = [...[...PAGES].filter(([, source]) => typeof source === 'string' && /^SNAIL$/m.test(source)).map(([address]) => address), ...WRITTEN_SNAILS];

/** A page's own words, for searching; '' for one that's written as you go there. */
export function searchText(address: string): string {
	const source = PAGES.get(address);
	return typeof source === 'string' ? source : '';
}

export const allPages = () => [...PAGES.keys()];
