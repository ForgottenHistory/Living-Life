import { getContext, setContext } from 'svelte';
import type { PageData } from '../../../../routes/apps/social/$types';
import { timeLabel, weekdayLabel } from '$lib/game/clock';
import type { DramaTone } from '$lib/game/drama';

/** What Lens gets: the /apps/social page's load, or /api/phone-app/lens. */
export type LensData = Omit<PageData, 'user'>;
export type LensPost = LensData['posts'][number];
export type LensAccountView = LensData['accounts'][number];

/** Where the app is: a tab, or someone's profile / one post / a tag over it. */
export type LensTab = 'home' | 'explore' | 'activity' | 'profile';

/** One person's stories: their posts from the last STORY_HOURS. */
export interface StoryGroup {
	/** Null = yours. */
	characterId: number | null;
	name: string;
	image: string | null;
	/** Oldest first, as stories play. */
	posts: LensPost[];
}

/** What every part of the app can do, lent by LensApp. */
export interface LensActions {
	/** Runs `/api/games/<id>/social/<path>`; the result, or null when it failed (the app shows why). */
	run: (key: string, path: string, body: object) => Promise<Record<string, unknown> | null>;
	/** The key of the action running now, if any. */
	busy: () => string | null;
	/** Someone's profile (a character id), or yours (null). */
	openProfile: (characterId: number | null) => void;
	openTag: (tag: string) => void;
	openPost: (postId: number) => void;
	/** Someone's stories (their posts from the last STORY_HOURS). */
	openStories: (characterId: number | null) => void;
	account: (characterId: number) => LensAccountView | undefined;
}

const KEY = Symbol('lens');

export function setLens(actions: LensActions): void {
	setContext(KEY, actions);
}

export function getLens(): LensActions {
	return getContext<LensActions>(KEY);
}

/** "Today 14:05", "Yesterday 09:00", "Tuesday 22:10". */
export function whenLabel(day: number, hour: number, minute: number, today: number): string {
	return `${day === today ? 'Today' : day === today - 1 ? 'Yesterday' : weekdayLabel(day)} ${timeLabel(hour, minute)}`;
}

/** "3m", "2h", "1d": how long ago, in game time, like a real feed. */
export function agoLabel(day: number, hour: number, minute: number, now: { day: number; hour: number; minute: number }): string {
	const minutes = (now.day - day) * 1440 + (now.hour - hour) * 60 + (now.minute - minute);
	if (minutes < 1) return 'now';
	if (minutes < 60) return `${minutes}m`;
	if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
	return `${Math.floor(minutes / 1440)}d`;
}

/** 1234 → "1,234"; 15300 → "15.3K". */
export function countLabel(n: number): string {
	if (n >= 10000) return `${(n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(/\.0$/, '')}K`;
	return n.toLocaleString('en-US');
}

/** A caption cut into plain text and hashtags, for rendering the tags as links. */
export function captionParts(text: string): { text: string; tag: boolean }[] {
	return text
		.split(/(#[A-Za-z0-9_]+)/g)
		.filter((part) => part !== '')
		.map((part) => ({ text: part, tag: /^#[A-Za-z0-9_]+$/.test(part) }));
}

/** A post or story about two characters: what it is, and its colour. */
export const DRAMA_LABEL: Record<DramaTone, string> = { beef: 'Beef with', love: 'With', truce: 'Made up with' };
export const DRAMA_TEXT: Record<DramaTone, string> = {
	beef: 'text-[var(--error)]',
	love: 'text-[var(--success)]',
	truce: 'text-[var(--warning)]'
};

/** Shared look, as the money app's. */
export const CARD = 'rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]';
export const HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3';
export const INPUT =
	'w-full min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]';
export const ICON_BUTTON =
	'inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 transition';
