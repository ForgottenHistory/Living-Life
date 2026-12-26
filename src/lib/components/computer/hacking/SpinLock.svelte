<script lang="ts">
	import { onMount } from 'svelte';
	import { frameLoop } from '$lib/components/computer/arcade/draw';
	import { inGap, type SpinLock } from '$lib/game/hackLocks';
	import { catchIt, thud } from './sounds.svelte';

	/** A spin lock: stop the needle in the gap of each ring, from the outside in. */
	let { lock, busy, onStop }: { lock: SpinLock; busy: boolean; onStop: (angle: number) => Promise<unknown> } = $props();

	let angle = $state(0);
	/** The needle stands still where you stopped it, until the answer's in. */
	let stopped = $state<'in' | 'out' | null>(null);
	let ring = $derived(lock.rings[Math.min(lock.done, lock.rings.length - 1)]);

	const radius = (i: number) => 180 - i * 28;
	/** A point on a circle, degrees clockwise from the top. */
	const point = (r: number, degrees: number) => {
		const a = ((degrees - 90) * Math.PI) / 180;
		return `${200 + r * Math.cos(a)} ${200 + r * Math.sin(a)}`;
	};
	const arc = (r: number, from: number, to: number) => `M${point(r, from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(r, to)}`;

	async function stop() {
		if (busy || stopped) return;
		const hit = inGap(ring, angle);
		stopped = hit ? 'in' : 'out';
		if (hit) catchIt(lock.done);
		else thud();
		await onStop(angle);
		stopped = null;
	}
	function onKey(event: KeyboardEvent) {
		if (event.key !== ' ' || (event.target instanceof HTMLInputElement && event.target.value)) return;
		event.preventDefault();
		event.stopPropagation();
		if (!event.repeat) stop();
	}

	onMount(() =>
		frameLoop((dt) => {
			if (!stopped) angle = (angle + ring.speed * dt + 360) % 360;
		})
	);
</script>

<svelte:window onkeydowncapture={onKey} />

<div class="text-center space-y-4">
	<button type="button" onpointerdown={stop} class="block mx-auto rounded-full select-none touch-none" aria-label="Stop the needle">
		<svg viewBox="0 0 400 400" class="w-[min(24rem,70vw,45vh)] h-auto" fill="none">
			{#each lock.rings as r, i (i)}
				{@const state = i < lock.done ? 'done' : i === lock.done ? 'now' : 'later'}
				{#if state === 'done'}
					<circle cx="200" cy="200" r={radius(i)} stroke="var(--hack-green)" stroke-width="12" opacity="0.75" />
				{:else}
					<path d={arc(radius(i), r.gap + r.width / 2, r.gap - r.width / 2 + 360)} stroke={state === 'now' ? 'var(--hack-dim)' : 'var(--hack-line)'} stroke-width="16" />
					{#if state === 'now'}<path d={arc(radius(i), r.gap - r.width / 2, r.gap + r.width / 2)} stroke="var(--hack-green)" stroke-width="5" />{/if}
				{/if}
			{/each}
			{#if lock.done < lock.rings.length}
				<path d="M{point(radius(lock.done) - 14, angle)}L{point(radius(lock.done) + 14, angle)}" stroke={stopped === 'out' ? 'var(--hack-red)' : stopped === 'in' ? 'var(--hack-green)' : 'var(--hack-amber)'} stroke-width="9" stroke-linecap="round" />
			{/if}
			<text x="200" y="200" text-anchor="middle" dominant-baseline="central" font-size="30" font-weight="900" fill="var(--hack-text)">{lock.done}/{lock.rings.length}</text>
		</svg>
	</button>
	<p class="text-sm hack-dim">Press <span class="font-bold hack-green">Space</span> or click when the needle is in the green gap.</p>
</div>
