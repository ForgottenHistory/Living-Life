/**
 * The city page's button classes, shared by every panel so they match.
 * Tailwind needs whole class strings, hence constants rather than a builder.
 */
export const PRIMARY_BUTTON =
	'px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap tabular-nums';

export const SECONDARY_BUTTON =
	'px-4 py-2 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl font-medium hover:bg-[var(--border-primary)] disabled:opacity-50 transition whitespace-nowrap';

export const SECTION_HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] pt-3';
