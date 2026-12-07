<script lang="ts">
	import { NEED_MAX, type NeedLevel } from '$lib/game/needs';
	import { NEED_FILL, NEED_TEXT } from './tones';

	/**
	 * One need (hunger or fatigue) as a header stat: the name, its level word,
	 * and a bar. The word only changes at thresholds; the bar shows every bit
	 * an action adds. Used in the city header and the time-passing screen.
	 */
	let { label, value, level }: { label: string; value: number; level: NeedLevel } = $props();

	// Each level has its colour, calm to alarming, so the need changes colour as it climbs.
	let textClass = $derived(NEED_TEXT[level.tone]);
	let fillClass = $derived(NEED_FILL[level.tone]);
	let percent = $derived(Math.max(0, Math.min(100, (value / NEED_MAX) * 100)));
</script>

<div title="{label} {Math.round(value)}/{NEED_MAX}">
	<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">{label}</p>
	<p class="text-xl font-semibold {textClass}">{level.label}</p>
	<div
		class="mt-1.5 w-24 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
		role="meter"
		aria-label={label}
		aria-valuemin={0}
		aria-valuemax={NEED_MAX}
		aria-valuenow={Math.round(value)}
	>
		<div class="h-full rounded-full {fillClass}" style="width: {percent}%"></div>
	</div>
</div>
