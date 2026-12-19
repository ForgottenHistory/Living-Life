<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		TIMING_ATTEMPTS,
		TIMING_SPEED_END,
		TIMING_SPEED_START,
		TIMING_ZONE_END,
		TIMING_ZONE_START,
		type MiniGame
	} from '$lib/game/minigames';
	import { PRIMARY_BUTTON } from '../buttons';

	/**
	 * A marker sweeps across a bar; press (Space, the button or the bar) while
	 * it's in the zone. Each attempt the zone narrows and the marker speeds
	 * up. Score: hits of TIMING_ATTEMPTS.
	 */
	let { game, onFinish }: { game: MiniGame; onFinish: (score: number) => void } = $props();

	const hitLabel = game.hitLabel ?? 'hit';

	let attempt = $state(0);
	let hits = $state(0);
	let position = $state(0);
	let zoneCentre = $state(0.5);
	let result = $state<'hit' | 'miss' | null>(null);

	// 0 at the first attempt, 1 at the last
	let progress = $derived(TIMING_ATTEMPTS > 1 ? Math.min(attempt, TIMING_ATTEMPTS - 1) / (TIMING_ATTEMPTS - 1) : 0);
	let zoneWidth = $derived(TIMING_ZONE_START + (TIMING_ZONE_END - TIMING_ZONE_START) * progress);
	let speed = $derived(TIMING_SPEED_START + (TIMING_SPEED_END - TIMING_SPEED_START) * progress);

	let frame: number | null = null;
	let pause: ReturnType<typeof setTimeout> | null = null;
	let phase = 0; // where in the back-and-forth the marker is, in sweeps
	let last = 0;
	let done = false;

	function newZone() {
		zoneCentre = zoneWidth / 2 + Math.random() * (1 - zoneWidth);
	}

	function step(now: number) {
		if (last) phase += ((now - last) / 1000) * speed;
		last = now;
		const t = phase % 2;
		position = t < 1 ? t : 2 - t;
		frame = requestAnimationFrame(step);
	}

	function press() {
		if (result || done) return;
		const hit = Math.abs(position - zoneCentre) <= zoneWidth / 2;
		if (hit) hits += 1;
		result = hit ? 'hit' : 'miss';
		if (frame !== null) cancelAnimationFrame(frame);
		frame = null;
		pause = setTimeout(() => {
			attempt += 1;
			result = null;
			if (attempt >= TIMING_ATTEMPTS) {
				done = true;
				onFinish(hits / TIMING_ATTEMPTS);
				return;
			}
			newZone();
			phase = Math.random() < 0.5 ? 0 : 1;
			last = 0;
			frame = requestAnimationFrame(step);
		}, 550);
	}

	function onKey(e: KeyboardEvent) {
		if (e.code === 'Space' || e.key === 'Enter') {
			e.preventDefault();
			press();
		}
	}

	onMount(() => {
		newZone();
		frame = requestAnimationFrame(step);
	});

	onDestroy(() => {
		if (frame !== null) cancelAnimationFrame(frame);
		if (pause) clearTimeout(pause);
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="flex items-center justify-between text-sm tabular-nums">
	<span class="text-[var(--text-secondary)]">{hits} good {hits === 1 ? hitLabel : `${hitLabel}s`}</span>
	<span class="text-[var(--text-muted)]">{Math.min(attempt + 1, TIMING_ATTEMPTS)} of {TIMING_ATTEMPTS}</span>
</div>

<button
	type="button"
	onclick={press}
	class="relative block w-full h-12 mt-5 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] overflow-hidden cursor-pointer"
	aria-label="Press now"
>
	<span
		class="absolute inset-y-0 border-x transition-colors {result === 'hit'
			? 'bg-[var(--success)]/30 border-[var(--success)]'
			: result === 'miss'
				? 'bg-[var(--error)]/20 border-[var(--error)]'
				: 'bg-[var(--accent-primary)]/15 border-[var(--accent-secondary)]'}"
		style="left: {(zoneCentre - zoneWidth / 2) * 100}%; width: {zoneWidth * 100}%"
	></span>
	<span class="absolute inset-y-1 w-1 -ml-0.5 rounded-full bg-[var(--accent-primary)]" style="left: {position * 100}%"></span>
</button>
<p class="text-center text-xs mt-2 h-4 {result === 'hit' ? 'text-[var(--success)]' : result === 'miss' ? 'text-[var(--error)]' : 'text-[var(--text-muted)]'}">
	{#if result === 'hit'}Good {hitLabel}!{:else if result === 'miss'}Missed{:else}Press Space, or the button, when it's in the zone{/if}
</p>

<div class="flex justify-center mt-4">
	<button type="button" onclick={press} disabled={result !== null} class={PRIMARY_BUTTON}>Now!</button>
</div>
