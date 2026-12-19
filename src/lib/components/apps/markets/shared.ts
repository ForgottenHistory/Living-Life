import type { PageData } from '../../../../routes/markets/$types';
import { formatMoney } from '$lib/game/money';
import { weekdayLabel, hourLabel } from '$lib/game/clock';

/** What the money app gets: the /markets page's load, or /api/phone-app/markets. */
export type MarketsData = Omit<PageData, 'user'>;

/** Runs an action on the server; the result, or null when it failed (the app shows why). */
export type RunAction = (key: string, url: string, body: object) => Promise<Record<string, unknown> | null>;

/** Status colour for a gain or loss, grey when flat. */
export function gainClass(n: number): string {
	return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
}

/** "+$12.50" / "−$3". */
export function signed(n: number): string {
	return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
}

/** "today", "tomorrow", the weekday, or "next Monday" a week or more out, from `today`. */
export function dayWord(day: number, today: number): string {
	if (day === today) return 'today';
	if (day === today + 1) return 'tomorrow';
	return day - today >= 7 ? `next ${weekdayLabel(day)}` : weekdayLabel(day);
}

/** "Tue 14:00", for chart points and the statement. */
export function stamp(day: number, hour: number): string {
	// The market's history runs from before your life began
	if (day < 1) return `${1 - day} ${1 - day === 1 ? 'day' : 'days'} before you arrived, ${hourLabel(hour)}`;
	return `${weekdayLabel(day).slice(0, 3)} ${hourLabel(hour)}`;
}

/** Shared look: a card, a list inside it, a quiet heading, an amount input. */
export const CARD = 'rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]';
export const HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3';
export const INPUT =
	'w-full min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm tabular-nums';
export const LINK_BUTTON = 'hover:text-[var(--text-primary)] underline-offset-2 hover:underline';

/** A pill toggle (MeetupModal's day chips). */
export function chipClass(on: boolean): string {
	return `px-3 py-1.5 rounded-full text-sm font-medium border transition ${
		on
			? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
			: 'border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-secondary)]'
	}`;
}
