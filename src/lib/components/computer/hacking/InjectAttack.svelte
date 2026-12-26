<script lang="ts">
	import { onMount } from 'svelte';
	import { INJECT_COUNT, INJECT_LINES } from '$lib/game/hackAttacks';
	import type { Tier } from '$lib/game/hacking';
	import { catchIt, tick } from './sounds.svelte';

	/** They're writing into your system: type the lines before they're done. */
	let { tier, onDone }: { tier: Tier; onDone: (won: boolean) => void } = $props();

	// svelte-ignore state_referenced_locally
	const lines = [...INJECT_LINES[tier]]
		.map((line) => ({ line, order: Math.random() }))
		.sort((a, b) => a.order - b.order)
		.slice(0, INJECT_COUNT)
		.map((l) => l.line);
	let at = $state(0);
	let typed = $state('');
	let field = $state<HTMLInputElement | null>(null);
	let line = $derived(lines[at] ?? '');

	function onInput() {
		tick();
		if (typed.toLowerCase() !== line) return;
		catchIt(at * 2);
		at++;
		typed = '';
		if (at >= lines.length) onDone(true);
	}
	onMount(() => field?.focus());
</script>

<!-- Typing goes here, wherever you clicked last -->
<svelte:window onkeydowncapture={(event) => event.target !== field && event.key.length === 1 && !event.ctrlKey && !event.metaKey && field?.focus()} />

<div class="w-full max-w-2xl space-y-4">
	{#each lines as text, i (i)}
		<p class="hack-panel px-5 py-3 text-2xl font-bold whitespace-pre {i < at ? 'hack-green' : i === at ? '!border-[var(--hack-green)]' : 'hack-dim opacity-60'}">
			{#if i === at}{#each text as ch, c (c)}<span
						class={c < typed.length ? (typed[c].toLowerCase() === ch ? 'hack-green' : 'bg-[var(--hack-red)] text-[var(--hack-ink)]') : c === typed.length ? 'border-b-4 border-[var(--hack-green)]' : ''}>{ch}</span
					>{/each}{:else}{text}{/if}
		</p>
	{/each}
	<input
		bind:this={field}
		bind:value={typed}
		oninput={onInput}
		onpaste={(event) => event.preventDefault()}
		autocomplete="off"
		spellcheck="false"
		class="hack-input w-full text-2xl"
		aria-label="Type the marked line"
	/>
</div>
