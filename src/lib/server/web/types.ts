import type { Game } from '../db/schema';

/** What a page can know when it's written for you. */
export interface SiteContext {
	game: Game;
	/** Your name, from your persona. */
	name: string;
	/** absMinutes. */
	now: number;
	/** What you've done on the web (`web_flags`): its value and when (absMinutes). */
	flags: ReadonlyMap<string, { value: string; at: number }>;
}

/** A page in the format of `parsePage` ($lib/game/web.ts), `{name}` and `{city}` filled in. */
export type PageSource = string | ((ctx: SiteContext) => string);

/** The Repository's headings, in Norbert's order. */
export const CATEGORIES = [
	{ id: 'useful', label: 'Useful, allegedly' },
	{ id: 'people', label: 'Where people talk' },
	{ id: 'city', label: 'About the city' },
	{ id: 'firms', label: 'Firms' },
	{ id: 'waste', label: 'Wastes of time' },
	{ id: 'questions', label: 'I have questions' }
] as const;

export interface Site {
	/** Where its front page is. */
	address: string;
	/** Its heading in the Repository, or null for one Norbert won't list. */
	category: (typeof CATEGORIES)[number]['id'] | null;
	/** Its name in lists, for a front page that's written as you go there. */
	title?: string;
	/** What Norbert says about it. */
	blurb: string;
	/** The front page is ''; the rest by path ("/about"). */
	pages: Record<string, PageSource>;
}
