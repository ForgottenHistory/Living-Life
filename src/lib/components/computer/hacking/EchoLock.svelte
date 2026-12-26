<script lang="ts">
	import { onMount } from 'svelte';
	import type { EchoView } from '$lib/game/hackLocks';
	import { pad as play } from './sounds.svelte';

	/** An echo: pads light up one after the other; click them back in the same order. */
	let { lock, onPlay }: { lock: EchoView; onPlay: (pads: number[]) => void } = $props();

	const SHOW_MS = 480;
	const GAP_MS = 130;
	/** Long enough to look up from the last round. */
	const READY_MS = 700;

	let lit = $state<number | null>(null);
	let watching = $state(true);
	let picked = $state<number[]>([]);

	onMount(() => {
		const timers = lock.show.flatMap((pad, i) => {
			const at = READY_MS + i * (SHOW_MS + GAP_MS);
			return [
				setTimeout(() => {
					lit = pad;
					play(pad);
				}, at),
				setTimeout(() => {
					lit = null;
					if (i === lock.show.length - 1) watching = false;
				}, at + SHOW_MS)
			];
		});
		return () => timers.forEach(clearTimeout);
	});

	function press(pad: number) {
		if (watching || picked.length >= lock.show.length) return;
		play(pad);
		lit = pad;
		setTimeout(() => (lit = lit === pad ? null : lit), 160);
		picked = [...picked, pad];
		// One wrong is enough: no need to finish
		if (pad !== lock.show[picked.length - 1] || picked.length === lock.show.length) {
			const all = picked;
			watching = true;
			setTimeout(() => onPlay(all), 300);
		}
	}
</script>

<div class="space-y-5 text-center">
	<p class="text-2xl font-black {picked.length === 0 && watching ? 'hack-cyan' : 'hack-green'}">{picked.length === 0 && watching ? 'WATCH' : 'PLAY IT BACK'}</p>
	<div class="inline-grid gap-2.5" style="grid-template-columns: repeat({lock.size}, minmax(0, 1fr))">
		{#each { length: lock.size * lock.size }, i (i)}
			<button
				type="button"
				disabled={watching}
				onclick={() => press(i)}
				class="{lock.size > 3 ? 'w-12 h-12 @4xl:w-16 @4xl:h-16' : 'w-14 h-14 @4xl:w-20 @4xl:h-20'} rounded-lg border-2 {lit === i
					? 'bg-[var(--hack-cyan)] border-[var(--hack-cyan)]'
					: watching
						? 'border-[var(--hack-line)] bg-[var(--hack-panel)]'
						: 'border-[var(--hack-green)]/50 bg-[var(--hack-green)]/10 hover:bg-[var(--hack-green)]/25'}"
				aria-label="Pad {i + 1}"
			></button>
		{/each}
	</div>
	<div class="flex justify-center gap-1.5" aria-label="{picked.length} of {lock.show.length} played">
		{#each { length: lock.show.length }, i (i)}<span class="w-3 h-3 rounded-full {i < picked.length ? 'bg-[var(--hack-green)]' : 'bg-[var(--hack-line)]'}"></span>{/each}
	</div>
	<p class="text-sm hack-dim">Round {lock.round + 1} of {lock.of}</p>
</div>
