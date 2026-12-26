<script lang="ts">
	import { onMount } from 'svelte';
	import { caught, type StreamLock } from '$lib/game/hackLocks';
	import { catchIt, thud, tick } from './sounds.svelte';

	/**
	 * A data stream: a wall of codes moving up, a line at a time. Find the wanted
	 * four side by side and catch any of them, with the mouse or the arrow keys
	 * and Enter, before the time is up.
	 */
	let { lock, onCatch }: { lock: StreamLock; onCatch: (at: number | null) => void } = $props();

	let size = $derived(lock.codes.length);
	/** How many lines the wall has moved, and when it last did. */
	let slid = $state(0);
	let slidAt = 0;
	// svelte-ignore state_referenced_locally
	let left = $state(lock.ms);
	/** The square you're on, where it is on the screen: the codes move under it. */
	let cursor = $state(0);
	let result = $state<'in' | 'out' | null>(null);

	/** Clicking this soon after it moved still counts for what was there before. */
	const GRACE_MS = 400;

	/** Which code is in a square, now or when it had moved `lines`. */
	const codeAt = (square: number, lines = slid) => (square + lines * lock.cols) % size;
	/** The code you're on, or once you've caught them, all four. */
	const held = (square: number) => (result === 'in' ? caught(lock, codeAt(square)) : square === cursor);

	function take() {
		const now = codeAt(cursor);
		const before = codeAt(cursor, slid + size / lock.cols - 1);
		send(!caught(lock, now) && slid > 0 && performance.now() - slidAt < GRACE_MS && caught(lock, before) ? before : now);
	}

	function send(at: number | null) {
		if (result) return;
		const hit = at !== null && caught(lock, at);
		result = hit ? 'in' : 'out';
		if (hit) catchIt(lock.done * 2);
		else thud();
		setTimeout(() => onCatch(at), 450);
	}

	const MOVES: Record<string, () => number> = { ArrowLeft: () => -1, ArrowRight: () => 1, ArrowUp: () => -lock.cols, ArrowDown: () => lock.cols };
	function onKey(event: KeyboardEvent) {
		const typing = event.target instanceof HTMLInputElement && event.target.value !== '';
		if (event.key === 'Enter' && !typing && !(event.target instanceof HTMLButtonElement)) take();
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
			const lines = Math.floor(gone / lock.slideMs);
			if (lines !== slid) {
				slid = lines;
				slidAt = performance.now();
			}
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
					take();
				}}
				class="h-9 @4xl:h-12 text-lg @4xl:text-xl font-bold cursor-pointer {held(square)
					? result === 'in'
						? 'bg-[var(--hack-green)] text-[var(--hack-ink)]'
						: result === 'out'
							? 'bg-[var(--hack-red)] text-[var(--hack-ink)]'
							: 'bg-[var(--hack-cyan)]/25 hack-cyan'
					: 'hack-green'}">{lock.codes[codeAt(square)]}</button
			>
		{/each}
	</div>
	<p class="text-sm hack-dim text-center">Find the four codes side by side and click any of them.</p>
</div>
