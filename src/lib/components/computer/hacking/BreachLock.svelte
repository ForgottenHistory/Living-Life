<script lang="ts">
	import { breachSolved, canPick, type BreachLock, type Cell } from '$lib/game/hacking';
	import { tick } from './sounds.svelte';

	/**
	 * The memory grid: pick codes, the first from the top row, then by turns
	 * from the last one's column and row, until the wanted ones stand in a row
	 * in your buffer. Sent when it's solved, or when there's no way left.
	 */
	let { lock, onSubmit }: { lock: BreachLock; onSubmit: (path: Cell[]) => void } = $props();

	let path = $state<Cell[]>([]);
	let hover = $state<Cell | null>(null);
	let sent = $state(false);

	const code = ([r, c]: Cell) => lock.grid[r][c];
	const at = (r: number, c: number) => path.findIndex(([pr, pc]) => pr === r && pc === c);
	let picked = $derived(path.map(code));
	/** How many of the wanted codes stand at the end of the buffer so far. */
	let matched = $derived.by(() => {
		for (let n = Math.min(lock.need.length, picked.length); n > 0; n--) {
			if (lock.need.slice(0, n).every((need, i) => picked[picked.length - n + i] === need)) return n;
		}
		return 0;
	});

	function pick(cell: Cell) {
		if (sent || !canPick(path, cell)) return;
		tick();
		path = [...path, cell];
		const stuck = !lock.grid.some((row, r) => row.some((_, c) => canPick(path, [r, c])));
		if (breachSolved(lock, path) || path.length >= lock.buffer || stuck) {
			sent = true;
			setTimeout(() => onSubmit(path), 250);
		}
	}
</script>

<div class="flex flex-wrap items-start justify-center gap-6">
	<div class="hack-panel p-3">
		<div class="grid gap-1" style="grid-template-columns: repeat({lock.grid.length}, minmax(0, 1fr))">
			{#each lock.grid as row, r (r)}
				{#each row as value, c (c)}
					{@const order = at(r, c)}
					{@const open = !sent && canPick(path, [r, c])}
					<button
						type="button"
						disabled={!open}
						onclick={() => pick([r, c])}
						onpointerenter={() => (hover = [r, c])}
						onpointerleave={() => (hover = null)}
						class="w-11 h-11 rounded text-sm font-bold tabular-nums border transition-colors {order >= 0
							? 'bg-[var(--hack-green)] text-[var(--hack-ink)] border-[var(--hack-green)]'
							: open
								? 'text-[var(--hack-green)] border-[var(--hack-green)]/50 bg-[var(--hack-green)]/10 hover:bg-[var(--hack-green)]/30'
								: 'border-transparent text-[var(--hack-dim)] opacity-60'}"
						aria-label="{value}, row {r + 1}, column {c + 1}"
					>
						{value}
					</button>
				{/each}
			{/each}
		</div>
	</div>
	<div class="space-y-5 max-w-60">
		<div>
			<p class="hack-heading mb-2">Get these in a row</p>
			<div class="flex gap-1.5">
				{#each lock.need as need, i (i)}
					<span
						class="w-10 h-10 rounded border flex items-center justify-center text-sm font-bold {i < matched
							? 'bg-[var(--hack-cyan)] text-[var(--hack-ink)] border-[var(--hack-cyan)]'
							: hover && canPick(path, hover) && i === matched && code(hover) === need
								? 'border-[var(--hack-cyan)] hack-cyan bg-[var(--hack-cyan)]/20'
								: 'border-[var(--hack-cyan)]/50 hack-cyan'}">{need}</span
					>
				{/each}
			</div>
		</div>
		<div>
			<p class="hack-heading mb-2">Buffer</p>
			<div class="flex flex-wrap gap-1.5">
				{#each { length: lock.buffer }, i (i)}
					<span class="w-9 h-9 rounded border border-dashed border-[var(--hack-line)] flex items-center justify-center text-xs font-bold hack-green">{picked[i] ?? ''}</span>
				{/each}
			</div>
		</div>
		<p class="text-xs hack-dim leading-relaxed">
			Start anywhere in the top row. Then pick from the lit column, then the lit row, and so on. Fill the buffer without the sequence and they
			hear you.
		</p>
	</div>
</div>
