<script lang="ts">
	import { onMount } from 'svelte';
	import { SIDES, circuitSolved, powered, type CircuitLock } from '$lib/game/hackLocks';
	import { tick } from './sounds.svelte';

	/**
	 * A circuit: click pieces to turn them until the power gets from the left
	 * to the right. Sent the moment it's closed, or when the power comes on and
	 * it isn't.
	 */
	let { lock, onRoute }: { lock: CircuitLock; onRoute: (turns: number[]) => void } = $props();

	// svelte-ignore state_referenced_locally
	let turns = $state<number[]>(lock.tiles.map(() => 0));
	// svelte-ignore state_referenced_locally
	let left = $state(lock.ms ?? Infinity);
	let sent = $state(false);
	let live = $derived(powered(lock, turns));

	const ENDS = ['M50 50V0', 'M50 50H100', 'M50 50V100', 'M50 50H0'];

	function send() {
		if (sent) return;
		sent = true;
		setTimeout(() => onRoute([...turns]), 350);
	}
	function turn(i: number) {
		if (sent) return;
		tick();
		turns[i]++;
		if (circuitSolved(lock, turns)) send();
	}

	onMount(() => {
		if (lock.ms === null) return;
		const until = performance.now() + lock.ms;
		const timer = setInterval(() => {
			if (sent) return;
			left = Math.max(0, until - performance.now());
			if (left === 0) send();
		}, 100);
		return () => clearInterval(timer);
	});
</script>

<div class="space-y-5 w-full max-w-xl">
	{#if lock.ms !== null}<div class="flex items-center gap-3">
		<span class="text-sm font-bold {left < 10_000 ? 'hack-red' : 'hack-amber'} whitespace-nowrap tabular-nums">Power on in {Math.ceil(left / 1000)}s</span>
		<div class="flex-1 h-2 rounded-full bg-[var(--hack-line)] overflow-hidden">
			<div class="h-full {left < 10_000 ? 'bg-[var(--hack-red)]' : 'bg-[var(--hack-amber)]'}" style="width: {(left / lock.ms) * 100}%"></div>
		</div>
	</div>{/if}
	<div class="flex justify-center">
		{#each ['in', 'out'] as end (end)}
			{#if end === 'out'}
				<div class="grid gap-1" style="grid-template-columns: repeat({lock.cols}, minmax(0, 1fr))">
					{#each lock.tiles as tile, i (i)}
						{@const on = live.has(i)}
						<button
							type="button"
							disabled={sent}
							onclick={() => turn(i)}
							class="w-11 h-11 @4xl:w-14 @4xl:h-14 rounded border transition-colors {on
								? 'border-[var(--hack-green)] bg-[var(--hack-green)]/15 text-[var(--hack-green)]'
								: 'border-[var(--hack-line)] bg-[var(--hack-panel)] text-[var(--hack-dim)] hover:border-[var(--hack-dim)]'}"
							aria-label="Piece, row {Math.floor(i / lock.cols) + 1}, column {(i % lock.cols) + 1}{on ? ', powered' : ''}"
						>
							<svg viewBox="0 0 100 100" class="w-full h-full transition-transform duration-150 motion-reduce:transition-none" style="transform: rotate({turns[i] * 90}deg)" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" aria-hidden="true">
								{#each SIDES as side, s (side)}{#if tile & side}<path d={ENDS[s]} />{/if}{/each}
							</svg>
						</button>
					{/each}
				</div>
			{/if}
			<div class="grid gap-1 w-10" aria-hidden="true">
				{#each { length: lock.rows }, r (r)}
					<span class="h-11 @4xl:h-14 flex items-center justify-center text-2xl font-black {end === 'in' ? 'hack-green' : sent && left > 0 ? 'hack-green' : 'hack-amber'}">{r === (end === 'in' ? lock.from : lock.to) ? '▶' : ''}</span>
				{/each}
			</div>
		{/each}
	</div>
	<p class="text-sm hack-dim text-center">Click pieces to turn them. Get the power from the left arrow to the right one{lock.ms === null ? '' : ' before it comes on'}.</p>
</div>
