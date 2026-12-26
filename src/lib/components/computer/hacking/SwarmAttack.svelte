<script lang="ts">
	import { onMount } from 'svelte';
	import { SWARM } from '$lib/game/hackAttacks';
	import type { Tier } from '$lib/game/hacking';
	import { catchIt } from './sounds.svelte';

	/** Bugs all over your screen, and more hatching: get them all before they fill it. */
	let { tier, onDone }: { tier: Tier; onDone: (won: boolean) => void } = $props();

	// svelte-ignore state_referenced_locally
	const { bugs, cols, rows, hatchMs } = SWARM[tier];
	let squares = $state<boolean[]>(Array.from({ length: cols * rows }, () => false));

	function hatch() {
		const free = squares.flatMap((bug, i) => (bug ? [] : [i]));
		if (free.length > 0) squares[free[Math.floor(Math.random() * free.length)]] = true;
		if (free.length <= 1) onDone(false);
	}
	function squash(i: number) {
		if (!squares[i]) return;
		squares[i] = false;
		catchIt(i % 5);
		if (!squares.includes(true)) onDone(true);
	}

	for (let i = 0; i < bugs; i++) hatch();
	onMount(() => {
		const timer = setInterval(hatch, hatchMs);
		return () => clearInterval(timer);
	});
</script>

<div class="grid gap-1.5" style="grid-template-columns: repeat({cols}, minmax(0, 1fr))">
	{#each squares as bug, i (i)}
		<button
			type="button"
			onpointerdown={() => squash(i)}
			onkeydown={(event) => event.key === 'Enter' && squash(i)}
			class="w-14 h-14 @4xl:w-16 @4xl:h-16 rounded-lg border-2 flex items-center justify-center touch-none {bug
				? 'border-[var(--hack-red)] bg-[var(--hack-red)]/25 hack-red cursor-pointer'
				: 'border-[var(--hack-line)] bg-[var(--hack-panel)] cursor-default'}"
			aria-label={bug ? 'Bug' : 'Clear'}
		>
			{#if bug}
				<svg class="w-10 h-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 8a4 4 0 014 4v3a4 4 0 01-8 0v-3a4 4 0 014-4zM12 8v11M9.500 8.500a2.500 2.500 0 015 0M8 11L4 9M8 14H3.500M8.500 17L5 19.500M16 11l4-2M16 14h4.500M15.500 17l3.500 2.500M10 5L8.500 3M14 5l1.500-2" /></svg>
			{/if}
		</button>
	{/each}
</div>
