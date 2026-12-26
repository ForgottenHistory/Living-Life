<script lang="ts">
	import { onMount } from 'svelte';
	import { ATTACKS, type Attack } from '$lib/game/hackAttacks';
	import type { Tier } from '$lib/game/hacking';
	import FloodAttack from './FloodAttack.svelte';
	import InjectAttack from './InjectAttack.svelte';
	import SwarmAttack from './SwarmAttack.svelte';
	import WiresAttack from './WiresAttack.svelte';
	import { intruder } from './sounds.svelte';

	/** Somebody is in your computer: it takes over the screen until you've thrown them out or run out of time. */
	let { attack, tier, elapsed, ejects, onEject, onDone }: { attack: Attack; tier: Tier; elapsed: number; ejects: number; onEject: () => void; onDone: (won: boolean) => void } = $props();

	const GAMES = { swarm: SwarmAttack, flood: FloodAttack, wires: WiresAttack, inject: InjectAttack };
	let Game = $derived(GAMES[attack.kind]);
	let left = $derived(Math.max(0, attack.at + attack.ms - elapsed));
	let result = $state<boolean | null>(null);

	function done(won: boolean) {
		if (result !== null) return;
		result = won;
		setTimeout(() => onDone(won), 450);
	}
	$effect(() => {
		if (left === 0) done(false);
	});
	onMount(intruder);
</script>

<div class="absolute inset-0 z-20 flex flex-col bg-[var(--hack-bg)] hack-alarm overflow-y-auto" role="alertdialog" aria-label="Somebody is in your computer">
	<div class="h-2 flex-shrink-0 bg-[var(--hack-line)]"><div class="h-full bg-[var(--hack-red)]" style="width: {(left / attack.ms) * 100}%"></div></div>
	<div class="flex items-end justify-between gap-4 px-5 pt-4">
		<div>
			<p class="text-sm font-bold hack-amber">Somebody is in your computer</p>
			<h3 class="hack-glitch hack-red text-4xl font-black tracking-widest" data-text={ATTACKS[attack.kind].name.toUpperCase()}>{ATTACKS[attack.kind].name.toUpperCase()}</h3>
		</div>
		<div class="flex items-center gap-5">
			{#if ejects > 0}
				<button type="button" class="hack-btn-alt hack-btn-danger" disabled={result !== null} onclick={onEject}>Eject ×{ejects}</button>
			{/if}
			<span class="text-4xl font-black tabular-nums hack-red">{Math.ceil(left / 1000)}</span>
		</div>
	</div>
	<p class="px-5 pt-1 text-base">{ATTACKS[attack.kind].how}.</p>
	<div class="relative flex-1 flex items-center justify-center p-5">
		<Game {tier} onDone={done} />
		{#if result !== null}
			<p class="absolute inset-0 flex items-center justify-center bg-[var(--hack-bg)]/80 text-5xl font-black tracking-widest {result ? 'hack-green' : 'hack-red'}" role="status">{result ? 'THROWN OUT' : 'THEY GOT IN'}</p>
		{/if}
	</div>
</div>
