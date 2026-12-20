<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { BET_LIMITS, betProblem, type CasinoGame } from '$lib/game/casino';
	import { CARD } from './shared';

	/** The stake for the next round: chips, or any whole amount within the table's limits. */
	let {
		kind,
		bet = $bindable(),
		money,
		disabled
	}: { kind: CasinoGame; bet: number; money: number; disabled: boolean } = $props();

	const CHIPS: Record<CasinoGame, number[]> = {
		slots: [1, 5, 10, 25, 50, 100],
		roulette: [5, 10, 25, 50, 100, 250, 500],
		blackjack: [10, 20, 50, 100, 250, 500]
	};

	let issue = $derived(betProblem(kind, bet, money));
</script>

<div class="{CARD} p-4">
	<div class="flex items-baseline justify-between gap-3">
		<p class="font-semibold text-[var(--text-primary)]">Bet</p>
		<p class="text-xs text-[var(--text-muted)] tabular-nums">
			{formatMoney(BET_LIMITS[kind].min)}–{formatMoney(BET_LIMITS[kind].max)}
		</p>
	</div>
	<div class="flex items-center gap-2 flex-wrap mt-3">
		{#each CHIPS[kind] as chip (chip)}
			<button
				type="button"
				onclick={() => (bet = chip)}
				{disabled}
				class="w-11 h-11 rounded-full text-sm font-semibold tabular-nums border-2 transition disabled:opacity-50 {bet === chip
					? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
					: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border-[var(--border-secondary)] hover:border-[var(--accent-primary)]'}"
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
			class="w-20 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm tabular-nums"
		/>
	</div>
	{#if issue}
		<p class="text-xs text-[var(--error)] mt-2">{issue}</p>
	{/if}
</div>
