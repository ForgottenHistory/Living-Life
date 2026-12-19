<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		MINIGAME_SECONDS,
		ORDERS_SHOW_MS_PER_ITEM,
		ORDERS_TARGET,
		orderLength,
		type MiniGame
	} from '$lib/game/minigames';
	import { SECONDARY_BUTTON } from '../buttons';

	/**
	 * Memorise an order, then make it in the same order. An order shows for a
	 * moment and hides; a wrong pick spoils it and the next one comes. Orders
	 * get longer as you go. Score: orders made of ORDERS_TARGET.
	 */
	let { game, onFinish }: { game: MiniGame; onFinish: (score: number) => void } = $props();

	const items = game.items ?? [];
	const unit = game.unit ?? 'order';

	let timeLeft = $state(MINIGAME_SECONDS);
	let made = $state(0);
	let order = $state<string[]>([]);
	let picked = $state(0);
	let showing = $state(true);
	let flash = $state<'made' | 'spoiled' | null>(null);

	let tick: ReturnType<typeof setInterval> | null = null;
	let timers: ReturnType<typeof setTimeout>[] = [];
	let done = false;

	function later(fn: () => void, ms: number) {
		timers.push(setTimeout(fn, ms));
	}

	/** A new order of distinct items, shown for a moment, then hidden. */
	function next() {
		const pool = [...items];
		const length = Math.min(orderLength(made), pool.length);
		const fresh: string[] = [];
		for (let i = 0; i < length; i++) fresh.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
		order = fresh;
		picked = 0;
		showing = true;
		later(() => (showing = false), ORDERS_SHOW_MS_PER_ITEM * length + 400);
	}

	function finish() {
		if (done) return;
		done = true;
		onFinish(Math.min(1, made / ORDERS_TARGET));
	}

	function pick(item: string) {
		if (showing || flash || done) return;
		if (item !== order[picked]) {
			flash = 'spoiled';
			later(() => {
				flash = null;
				next();
			}, 600);
			return;
		}
		picked += 1;
		if (picked === order.length) {
			made += 1;
			flash = 'made';
			later(() => {
				flash = null;
				next();
			}, 500);
		}
	}

	onMount(() => {
		next();
		const startedAt = Date.now();
		tick = setInterval(() => {
			timeLeft = Math.max(0, MINIGAME_SECONDS - (Date.now() - startedAt) / 1000);
			if (timeLeft <= 0) finish();
		}, 100);
	});

	onDestroy(() => {
		if (tick) clearInterval(tick);
		timers.forEach(clearTimeout);
	});
</script>

<div class="flex items-center justify-between text-sm tabular-nums">
	<span class="text-[var(--text-secondary)]">{made} {made === 1 ? unit : `${unit}s`} made</span>
	<span class="text-[var(--text-muted)]">{Math.ceil(timeLeft)} s</span>
</div>
<div class="h-1 rounded-full bg-[var(--bg-tertiary)] mt-2 overflow-hidden">
	<div class="h-full bg-[var(--accent-primary)]" style="width: {(timeLeft / MINIGAME_SECONDS) * 100}%"></div>
</div>

<!-- The order: shown, then hidden as empty slots that fill as you pick -->
<div class="mt-5 min-h-[4.5rem] flex flex-wrap items-center justify-center gap-2" aria-live="polite">
	{#each order as item, i (i)}
		<span
			class="px-3 py-2 rounded-lg text-sm border transition {showing || i < picked
				? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border-[var(--border-secondary)]'
				: 'bg-transparent text-transparent border-dashed border-[var(--border-secondary)]'} {flash === 'made'
				? 'border-[var(--success)]'
				: flash === 'spoiled'
					? 'border-[var(--error)]'
					: ''}"
		>
			{showing || i < picked ? item : '·'.repeat(Math.max(3, item.length))}
		</span>
	{/each}
</div>
<p class="text-center text-xs mt-1 h-4 {flash === 'spoiled' ? 'text-[var(--error)]' : flash === 'made' ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}">
	{#if flash === 'made'}Done!{:else if flash === 'spoiled'}Wrong, next {unit}{:else if showing}Memorise it…{:else}Your turn{/if}
</p>

<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-4">
	{#each items as item (item)}
		<button type="button" onclick={() => pick(item)} disabled={showing || flash !== null} class="{SECONDARY_BUTTON} text-sm">
			{item}
		</button>
	{/each}
</div>
