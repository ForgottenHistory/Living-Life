<script lang="ts" module>
	/** The clock and needs at one moment: before an action, and after it. */
	export interface TimeSnapshot {
		day: number;
		hour: number;
		minute: number;
		hunger: number;
		fatigue: number;
	}
</script>

<script lang="ts">
	import { addMinutes, MINUTES_PER_DAY, MINUTES_PER_HOUR, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { fatigueLevel, hungerLevel } from '$lib/game/needs';
	import NeedMeter from './NeedMeter.svelte';
	import { PHASE_TEXT } from './tones';

	/**
	 * Full-screen interlude while an action moves the clock (travel, wait, eat,
	 * work, sleep, apply). Shows `from` until the server answers with `to`,
	 * then runs the clock and needs from one to the other so you watch the time
	 * go, and calls `onDone`. Same look as the city page's chat loading screen.
	 *
	 * Behind it, the art of where you are (`fromScene`) fades into the art of
	 * where you end up (`toScene`, known once the server answers) as the clock
	 * runs: a new place for travel, a new phase of the day for waiting.
	 */
	let {
		label,
		place,
		from,
		to,
		fromScene,
		toScene,
		onDone
	}: {
		label: string;
		place: string;
		from: TimeSnapshot;
		to: TimeSnapshot | null;
		/** Null where there's no art (someone's own place) */
		fromScene: string | null;
		toScene: string | null;
		onDone: () => void;
	} = $props();

	/** How long the clock takes to run, and how long the result stays up after. */
	const RUN_MS = 1600;
	const HOLD_MS = 600;

	let progress = $state(0);

	const absolute = (t: TimeSnapshot) => (t.day - 1) * MINUTES_PER_DAY + t.hour * MINUTES_PER_HOUR + t.minute;
	const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

	let shown = $derived.by(() => {
		const end = to ?? from;
		const start = absolute(from);
		const clock = addMinutes(1, 0, 0, Math.round(start + (absolute(end) - start) * progress));
		return {
			...clock,
			hunger: from.hunger + (end.hunger - from.hunger) * progress,
			fatigue: from.fatigue + (end.fatigue - from.fatigue) * progress
		};
	});
	let phase = $derived(phaseAt(shown.hour));

	$effect(() => {
		if (!to) return;
		// Reduced motion: jump straight to the result.
		const run = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : RUN_MS;
		const started = performance.now();
		let frame = 0;
		let hold: ReturnType<typeof setTimeout> | undefined;

		const step = (now: number) => {
			const t = run === 0 ? 1 : Math.min(1, (now - started) / run);
			progress = ease(t);
			if (t < 1) frame = requestAnimationFrame(step);
			else hold = setTimeout(() => onDone(), HOLD_MS);
		};
		frame = requestAnimationFrame(step);

		return () => {
			cancelAnimationFrame(frame);
			clearTimeout(hold);
		};
	});
</script>

<div
	class="fixed inset-0 z-50 bg-[var(--bg-primary)] flex flex-col items-center justify-center gap-10 p-6 text-center"
	role="status"
	aria-live="polite"
>
	<!-- Scene art, decorative: the text says where you are going. -->
	{#if fromScene}
		<img src={fromScene} alt="" class="absolute inset-0 w-full h-full object-cover" style="opacity: {1 - progress}" />
	{/if}
	{#if toScene}
		<img src={toScene} alt="" class="absolute inset-0 w-full h-full object-cover" style="opacity: {progress}" />
	{/if}
	<div class="absolute inset-0 bg-[var(--bg-primary)]/70"></div>

	<div class="relative">
		<p class="text-2xl font-semibold text-[var(--text-primary)]">{label}</p>
		<p class="text-sm text-[var(--text-muted)] mt-2">{place}</p>
	</div>

	<div class="relative">
		<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">
			{weekdayLabel(shown.day)} · Day {shown.day} ·
			<span class={PHASE_TEXT[phase.id]}>{phase.label}</span>
		</p>
		<p class="text-6xl font-semibold tabular-nums mt-2 {PHASE_TEXT[phase.id]}">
			{timeLabel(shown.hour, shown.minute)}
		</p>
	</div>

	<div class="relative flex items-start gap-10 text-left">
		<NeedMeter label="Hunger" value={shown.hunger} level={hungerLevel(shown.hunger)} />
		<NeedMeter label="Fatigue" value={shown.fatigue} level={fatigueLevel(shown.fatigue)} />
	</div>
</div>
