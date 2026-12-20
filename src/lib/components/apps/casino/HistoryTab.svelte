<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import type { CasinoGame } from '$lib/game/casino';
	import { CARD, HEADING, gainClass, signed, type Round, type Tally } from './shared';
	import { SECONDARY_BUTTON } from '$lib/components/game/buttons';

	/** Every round kept, newest first, and the totals per game. */
	let {
		rounds,
		more,
		stats,
		loading,
		onMore
	}: {
		rounds: Round[];
		more: boolean;
		stats: Record<CasinoGame | 'all', Tally>;
		loading: boolean;
		onMore: () => void;
	} = $props();

	const ROWS: { id: CasinoGame | 'all'; label: string }[] = [
		{ id: 'slots', label: 'Slots' },
		{ id: 'roulette', label: 'Roulette' },
		{ id: 'blackjack', label: 'Blackjack' },
		{ id: 'all', label: 'All games' }
	];
	const LABEL: Record<CasinoGame, string> = { slots: 'Slots', roulette: 'Roulette', blackjack: 'Blackjack' };

	/** What came back to you, as a share of what you staked. */
	function returnRate(t: Tally): string {
		return t.staked > 0 ? `${Math.round(((t.staked + t.net) / t.staked) * 100)}%` : '–';
	}
</script>

<div class="space-y-5">
	<div class="{CARD} p-4">
		<h3 class={HEADING}>Totals</h3>
		<div class="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 gap-y-1.5 text-sm tabular-nums">
			<span class="text-xs text-[var(--text-muted)]"></span>
			<span class="text-xs text-[var(--text-muted)] text-right">Rounds</span>
			<span class="text-xs text-[var(--text-muted)] text-right">Returned</span>
			<span class="text-xs text-[var(--text-muted)] text-right">Net</span>
			{#each ROWS as row (row.id)}
				<span class="{row.id === 'all' ? 'font-semibold pt-1 border-t border-[var(--border-primary)]' : ''} text-[var(--text-primary)]">{row.label}</span>
				<span class="{row.id === 'all' ? 'pt-1 border-t border-[var(--border-primary)]' : ''} text-right text-[var(--text-secondary)]">{stats[row.id].rounds}</span>
				<span class="{row.id === 'all' ? 'pt-1 border-t border-[var(--border-primary)]' : ''} text-right text-[var(--text-secondary)]">{returnRate(stats[row.id])}</span>
				<span class="{row.id === 'all' ? 'pt-1 border-t border-[var(--border-primary)]' : ''} text-right {gainClass(stats[row.id].net)}">{signed(stats[row.id].net)}</span>
			{/each}
		</div>
		{#if stats.all.best > 0}
			<p class="text-xs text-[var(--text-muted)] mt-3">Biggest win: <span class="text-[var(--success)] tabular-nums">{signed(stats.all.best)}</span></p>
		{/if}
	</div>

	<div>
		<h3 class={HEADING}>Rounds</h3>
		{#if rounds.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nothing played yet.</p>
		{:else}
			<div class="{CARD} overflow-hidden">
				{#each rounds as r (r.id)}
					<div class="flex items-center gap-3 px-3 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
						<div class="min-w-0 flex-1">
							<p class="text-sm text-[var(--text-primary)] truncate">
								{LABEL[r.kind]} <span class="text-[var(--text-secondary)]">· {r.detail}</span>
							</p>
							<p class="text-xs text-[var(--text-muted)] tabular-nums">
								{weekdayLabel(r.day).slice(0, 3)}
								{timeLabel(r.hour, r.minute)} · {formatMoney(r.stake)} staked{r.online ? ' · online' : ''}
							</p>
						</div>
						<p class="text-sm font-semibold tabular-nums {gainClass(r.returned - r.stake)}">{signed(r.returned - r.stake)}</p>
					</div>
				{/each}
			</div>
			{#if more}
				<div class="flex justify-center mt-3">
					<button type="button" onclick={onMore} disabled={loading} class={SECONDARY_BUTTON}>{loading ? 'Loading…' : 'Show more'}</button>
				</div>
			{/if}
		{/if}
	</div>
</div>
