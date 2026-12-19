<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PHASE_TEXT } from './tones';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';

	/**
	 * The header of the money pages (Markets, the casino), as on a text
	 * thread: back to the city, a title, then the clock and your cash.
	 */
	let {
		title,
		subtitle,
		clock,
		money,
		children
	}: {
		title: string;
		subtitle: string;
		clock: { day: number; hour: number; minute: number };
		money: number;
		/** More figures, before the clock. */
		children?: Snippet;
	} = $props();

	let phase = $derived(phaseAt(clock.hour));
</script>

<div class="flex items-center justify-between gap-x-10 gap-y-3 flex-wrap px-6 py-4 border-b border-[var(--border-primary)]">
	<div class="flex items-center gap-4 min-w-0">
		<a
			href="/city"
			aria-label="Back to the city"
			class="p-3 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] transition flex-shrink-0"
		>
			<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
		</a>
		<div class="min-w-0">
			<h1 class="text-2xl font-bold text-[var(--text-primary)] leading-tight truncate">{title}</h1>
			<p class="text-sm text-[var(--text-muted)]">{subtitle}</p>
		</div>
	</div>

	<div class="flex items-center gap-8 flex-wrap">
		{@render children?.()}
		<div>
			<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Money</p>
			<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">{formatMoney(money)}</p>
		</div>
		<div>
			<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Day {clock.day}</p>
			<p class="text-xl font-semibold text-[var(--text-primary)]">{weekdayLabel(clock.day)}</p>
		</div>
		<div>
			<p class="text-[0.7rem] uppercase tracking-wider {PHASE_TEXT[phase.id]}">{phase.label}</p>
			<p class="text-xl font-semibold tabular-nums {PHASE_TEXT[phase.id]}">{timeLabel(clock.hour, clock.minute)}</p>
		</div>
	</div>
</div>
