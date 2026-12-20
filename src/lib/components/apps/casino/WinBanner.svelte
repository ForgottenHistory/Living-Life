<script lang="ts">
	import CoinShower from './CoinShower.svelte';
	import { signed } from './shared';

	/**
	 * The result of a round, casino style: a flashing "WINNER" (or "BIG WIN",
	 * "JACKPOT") with coins on a win, a quiet line on a loss. Shown over its
	 * game's panel, which must be `relative`.
	 */
	let { net, stake, label }: { net: number; stake: number; label: string } = $props();

	let headline = $derived(net >= stake * 20 ? 'Jackpot!!!' : net >= stake * 4 ? 'Big win!!' : net > 0 ? 'Winner!' : net === 0 ? 'Push' : 'No luck');
</script>

{#if net > 0}
	<CoinShower count={net >= stake * 4 ? 40 : 20} />
{/if}
<div class="text-center">
	{#if net > 0}
		<p class="casino-win text-3xl">{headline}</p>
		<p class="mt-1 text-lg font-bold tabular-nums casino-neon-green">{label} · {signed(net)}</p>
	{:else}
		<p class="text-sm font-semibold uppercase tracking-widest text-[var(--casino-text-dim)]">{headline}</p>
		<p class="mt-1 text-lg font-bold tabular-nums {net < 0 ? 'casino-neon-red' : 'text-[var(--casino-text)]'}">{label} · {signed(net)}</p>
	{/if}
</div>
