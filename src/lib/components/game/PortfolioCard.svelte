<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { weekdayLabel } from '$lib/game/clock';

	/**
	 * Your investments, beside Lately on the city page: what your shares are
	 * worth now and how they've done, the lottery tickets waiting on a draw,
	 * and the way to the Markets page.
	 */
	let {
		portfolio,
		tickets,
		day
	}: {
		portfolio: { value: number; gain: number; holdings: { ticker: string; shares: number; value: number; gain: number }[] };
		tickets: { pending: { drawDay: number }[] };
		day: number;
	} = $props();

	let nextDraw = $derived(tickets.pending.reduce((d, t) => Math.min(d, t.drawDay), Infinity));

	function gainClass(gain: number): string {
		return gain > 0 ? 'text-[var(--success)]' : gain < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
	}

	function signed(n: number): string {
		return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
	}
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Investments</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		<a href="/markets" class="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-tertiary)] transition">
			<div class="min-w-0">
				<p class="text-sm text-[var(--text-primary)]">Portfolio</p>
				{#if portfolio.holdings.length > 0}
					<p class="text-xs mt-0.5 tabular-nums {gainClass(portfolio.gain)}">{signed(portfolio.gain)} overall</p>
				{:else}
					<p class="text-xs text-[var(--text-muted)] mt-0.5">No shares yet</p>
				{/if}
			</div>
			<div class="flex items-center gap-3">
				<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums">{formatMoney(portfolio.value)}</p>
				<span class="text-xs text-[var(--text-muted)]">Markets ›</span>
			</div>
		</a>
		{#each portfolio.holdings as h (h.ticker)}
			<div class="flex items-center justify-between gap-4 px-4 py-2 border-t border-[var(--border-primary)] text-xs tabular-nums">
				<span class="text-[var(--text-secondary)]">{h.shares} {h.ticker}</span>
				<span class="flex gap-3">
					<span class={gainClass(h.gain)}>{signed(h.gain)}</span>
					<span class="text-[var(--text-primary)]">{formatMoney(h.value)}</span>
				</span>
			</div>
		{/each}
		{#if tickets.pending.length > 0}
			<div class="px-4 py-2.5 border-t border-[var(--border-primary)]">
				<p class="text-xs text-[var(--text-muted)]">
					{tickets.pending.length} lottery {tickets.pending.length === 1 ? 'ticket' : 'tickets'} for
					{nextDraw === day ? "tonight's" : `${weekdayLabel(nextDraw)}'s`} draw
				</p>
			</div>
		{/if}
	</div>
</section>
