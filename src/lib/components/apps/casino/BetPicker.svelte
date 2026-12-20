<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { BET_LIMITS, betProblem, type CasinoGame } from '$lib/game/casino';
	import { chip as chipSound } from './sounds.svelte';

	/** The stake for the next round: poker chips, or any whole amount within the table's limits. */
	let {
		kind,
		bet = $bindable(),
		money,
		disabled
	}: { kind: CasinoGame; bet: number; money: number; disabled: boolean } = $props();

	const CHIPS: Record<CasinoGame, number[]> = {
		slots: [1, 5, 10, 25, 50, 100],
		roulette: [5, 10, 25, 50, 100, 250, 500],
		blackjack: [10, 20, 50, 100, 250, 500],
		mines: [1, 5, 10, 25, 50, 100, 250, 500],
		crash: [1, 5, 10, 25, 50, 100, 250, 500]
	};

	/** Chip colours by value, as on a real table. */
	function chipColour(value: number): string {
		if (value >= 500) return 'var(--casino-chip-purple)';
		if (value >= 250) return 'var(--casino-chip-orange)';
		if (value >= 100) return 'var(--casino-chip-black)';
		if (value >= 50) return 'var(--casino-chip-blue)';
		if (value >= 25) return 'var(--casino-chip-green)';
		if (value >= 5) return 'var(--casino-chip-red)';
		return 'var(--casino-chip-blue)';
	}

	let issue = $derived(betProblem(kind, bet, money));
</script>

<div class="casino-panel p-4">
	<div class="flex items-baseline justify-between gap-3">
		<p class="font-black uppercase tracking-widest casino-neon-gold">Place your bet</p>
		<p class="text-xs text-[var(--casino-text-dim)] tabular-nums">
			{formatMoney(BET_LIMITS[kind].min)}–{formatMoney(BET_LIMITS[kind].max)}
		</p>
	</div>
	<div class="flex items-center gap-2.5 flex-wrap mt-3">
		{#each CHIPS[kind] as chip (chip)}
			<button
				type="button"
				onclick={() => {
					bet = chip;
					chipSound();
				}}
				{disabled}
				aria-pressed={bet === chip}
				class="casino-chip"
				style="--chip: {chipColour(chip)}"
			>
				{chip}
			</button>
		{/each}
		<input
			type="number"
			min={BET_LIMITS[kind].min}
			max={BET_LIMITS[kind].max}
			step="1"
			bind:value={bet}
			{disabled}
			aria-label="Bet"
			class="w-20 px-2 py-2 rounded-xl bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] text-[var(--casino-gold-light)] font-bold text-sm tabular-nums"
		/>
	</div>
	{#if issue}
		<p class="text-xs font-semibold casino-neon-red mt-2">{issue}</p>
	{/if}
</div>
