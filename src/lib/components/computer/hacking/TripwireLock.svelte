<script lang="ts">
	import { canStep, type TripwireView } from '$lib/game/hackLocks';
	import { SvelteSet } from 'svelte/reactivity';
	import { tick } from './sounds.svelte';

	/**
	 * Tripwires: cross from left to right, a square at a time. A number says how
	 * many wires are around it. Only the server knows where the others are.
	 */
	let { lock, busy, onTread }: { lock: TripwireView; busy: boolean; onTread: (square: number) => void } = $props();

	/** Squares you've marked yourself with a right click. */
	const marked = new SvelteSet<number>();
	const COUNT = ['', 'hack-green', 'hack-cyan', 'hack-amber', 'hack-red'];

	function mark(event: MouseEvent, i: number) {
		event.preventDefault();
		if (lock.squares[i] !== null) return;
		if (!marked.delete(i)) marked.add(i);
	}
</script>

<div class="space-y-5">
	<div class="flex items-center justify-center gap-3">
		<span class="hack-green text-2xl font-black" aria-hidden="true">▶</span>
		<div class="grid gap-1" style="grid-template-columns: repeat({lock.cols}, minmax(0, 1fr))">
			{#each lock.squares as square, i (i)}
				{@const open = !busy && canStep(lock, i)}
				{@const exit = i % lock.cols === lock.cols - 1}
				<button
					type="button"
					aria-disabled={!open}
					onclick={() => {
						if (!open || marked.has(i)) return;
						tick();
						onTread(i);
					}}
					oncontextmenu={(event) => mark(event, i)}
					class="w-10 h-10 @4xl:w-12 @4xl:h-12 rounded border text-xl font-black flex items-center justify-center {square === 'wire'
						? 'bg-[var(--hack-red)]/20 border-[var(--hack-red)] hack-red'
						: square !== null
							? `border-transparent bg-[var(--hack-green)]/5 ${COUNT[Math.min(square, 4)]}`
							: open
								? 'border-[var(--hack-green)]/60 bg-[var(--hack-green)]/20 hover:bg-[var(--hack-green)]/45 cursor-pointer'
								: exit
									? 'border-dashed border-[var(--hack-amber)]/60 bg-[var(--hack-panel)] cursor-default'
									: 'border-[var(--hack-line)] bg-[var(--hack-panel)] cursor-default'}"
					aria-label="Row {Math.floor(i / lock.cols) + 1}, column {(i % lock.cols) + 1}: {square === 'wire' ? 'a wire' : square !== null ? `${square} around it` : marked.has(i) ? 'marked' : 'unknown'}"
				>
					{#if square === 'wire'}✕{:else if square !== null}{square || ''}{:else if marked.has(i)}<span class="hack-red">!</span>{/if}
				</button>
			{/each}
		</div>
		<span class="hack-amber text-2xl font-black" aria-hidden="true">▶</span>
	</div>
	<p class="text-sm hack-dim text-center max-w-lg mx-auto">Get across to the right. A number is how many wires touch that square, corners too. Right-click to mark one you're sure of.</p>
</div>
