/**
 * Colour classes for the time of day and need levels. Written out in full so
 * Tailwind sees them; the colours themselves are `--phase-*` and `--need-*`
 * in app.css.
 */
import type { PhaseId } from '$lib/game/clock';
import type { NeedTone } from '$lib/game/needs';

export const PHASE_TEXT: Record<PhaseId, string> = {
	morning: 'text-[var(--phase-morning)]',
	afternoon: 'text-[var(--phase-afternoon)]',
	evening: 'text-[var(--phase-evening)]',
	night: 'text-[var(--phase-night)]'
};

export const NEED_TEXT: Record<NeedTone, string> = {
	fine: 'text-[var(--need-fine)]',
	mild: 'text-[var(--need-mild)]',
	moderate: 'text-[var(--need-moderate)]',
	pressing: 'text-[var(--need-pressing)]',
	critical: 'text-[var(--need-critical)]'
};

export const NEED_FILL: Record<NeedTone, string> = {
	fine: 'bg-[var(--need-fine)]',
	mild: 'bg-[var(--need-mild)]',
	moderate: 'bg-[var(--need-moderate)]',
	pressing: 'bg-[var(--need-pressing)]',
	critical: 'bg-[var(--need-critical)]'
};
