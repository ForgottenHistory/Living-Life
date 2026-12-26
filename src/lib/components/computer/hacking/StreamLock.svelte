<script lang="ts">
	import { onMount } from 'svelte';
	import { STREAM_NEED, type StreamLock } from '$lib/game/hackLocks';
	import { catchIt, thud, tick } from './sounds.svelte';

	/**
	 * A data stream: a wall of codes sliding along, one square at a time. Find
	 * the wanted four in a row and catch them, with the mouse or the arrow keys
	 * and Enter, before the time is up.
	 */
	let { lock, onCatch }: { lock: StreamLock; onCatch: (at: number | null) => void } = $props();

	let size = $derived(lock.codes.length);
	/** How far the wall has slid. */
	let slid = $state(0);
	// svelte-ignore state_referenced_locally
	let left = $state(lock.ms);
	/** The square you're on, where it is on the screen: the codes slide under it. */
	let cursor = $state(0);
	let result = $state<'in' | 'out' | null>(null);

	/** Which code is in a square now. */
	const codeAt = (square: number) => (square + slid) % size;
	const held = (square: number) => (square - cursor + size) % size < STREAM_NEED;

	function send(at: number | null) {
		if (result) return;
		const hit = at !== null && lock.need.every((code, i) => lock.codes[(at + i) % size] === code);
		result = hit ? 'in' : 'out';
		if (hit) catchIt(lock.done * 2);
		else thud();
		setTimeout(() => onCatch(at), 450);
	}

	const MOVES: Record<string, () => number> = { ArrowLeft: () => -1, ArrowRight: () => 1, ArrowUp: () => -lock.cols, ArrowDown: () => lock.cols };
	function onKey(event: KeyboardEvent) {
		const typing = event.target instanceof HTMLInputElement && event.target.value !== '';
		if (event.key === 'Enter' && !typing && !(event.target instanceof HTMLButtonElement)) send(codeAt(cursor));
		else if (event.key in MOVES) {
			tick();
			cursor = (cursor + MOVES[event.key]() + size) % size;
		} else return;
		event.preventDefault();
		event.stopPropagation();
	}

	onMount(() => {
		const from = performance.now();
		const timer = setInterval(() => {
			if (result) return;
			const gone = performance.now() - from;
			slid = Math.floor(gone / lock.slideMs) % size;
			left = Math.max(0, lock.ms - gone);
			if (left === 0) send(null);
		}, 50);
		return () => clearInterval(timer);
	});
</script>

<svelte:window onkeydowncapture={onKey} />

<div class="w-full max-w-2xl space-y-4">
	<div class="flex items-center justify-between gap-4">
		<div class="flex items-center gap-2">
			<span class="hack-heading">Find</span>
			{#each lock.need as code, i (i)}<span class="px-2 py-1 rounded border border-[var(--hack-cyan)] text-xl font-black hack-cyan">{code}</span>{/each}
		</div>
		<div class="flex gap-1.5" aria-label="{lock.done} of {lock.of} caught">
			{#each { length: lock.of }, i (i)}<span class="w-6 h-3 rounded-sm {i < lock.done ? 'bg-[var(--hack-green)]' : 'bg-[var(--hack-line)]'}"></span>{/each}
		</div>
	</div>
	<div class="h-2 rounded-full bg-[var(--hack-line)] overflow-hidden">
		<div class="h-full {left < lock.ms / 3 ? 'bg-[var(--hack-red)]' : 'bg-[var(--hack-amber)]'}" style="width: {(left / lock.ms) * 100}%"></div>
	</div>
	<div class="hack-panel p-2 grid" style="grid-template-columns: repeat({lock.cols}, minmax(0, 1fr))">
		{#each { length: size }, square (square)}
			<button
				type="button"
				tabindex="-1"
				onpointerenter={() => (cursor = square)}
				onpointerdown={() => {
					cursor = square;
					send(codeAt(square));
				}}
				class="h-9 @4xl:h-11 text-base @4xl:text-lg font-bold cursor-pointer {held(square)
					? result === 'in'
						? 'bg-[var(--hack-green)] text-[var(--hack-ink)]'
						: result === 'out'
							? 'bg-[var(--hack-red)] text-[var(--hack-ink)]'
							: 'bg-[var(--hack-cyan)]/25 hack-cyan'
					: 'hack-green'}">{lock.codes[codeAt(square)]}</button
			>
		{/each}
	</div>
	<p class="text-sm hack-dim text-center">Find the four codes in a row and click the first one. A row carries on at the start of the next.</p>
</div>
