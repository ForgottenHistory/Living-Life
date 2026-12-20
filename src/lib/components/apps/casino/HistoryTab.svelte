<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import type { CasinoGame } from '$lib/game/casino';
	import { neonGain, signed, type Round, type Tally } from './shared';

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
	const LABEL: Record<CasinoGame, { text: string; neon: string }> = {
		slots: { text: 'Slots', neon: 'casino-neon-pink' },
		roulette: { text: 'Roulette', neon: 'casino-neon-cyan' },
		blackjack: { text: 'Blackjack', neon: 'casino-neon-green' }
	};

	/** What came back to you, as a share of what you staked. */
	function returnRate(t: Tally): string {
		return t.staked > 0 ? `${Math.round(((t.staked + t.net) / t.staked) * 100)}%` : '–';
	}
</script>

<div class="space-y-5">
	<div class="casino-panel p-4">
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-gold mb-3">Your totals</h3>
		<div class="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 gap-y-1.5 text-sm tabular-nums">
			<span></span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Rounds</span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Returned</span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Net</span>
			{#each ROWS as row (row.id)}
				{@const line = row.id === 'all' ? 'pt-1 border-t border-[var(--casino-gold-deep)]' : ''}
				<span class="{line} font-bold">{row.label}</span>
				<span class="{line} text-right text-[var(--casino-text-dim)]">{stats[row.id].rounds}</span>
				<span class="{line} text-right text-[var(--casino-text-dim)]">{returnRate(stats[row.id])}</span>
				<span class="{line} text-right font-bold {neonGain(stats[row.id].net)}">{signed(stats[row.id].net)}</span>
			{/each}
		</div>
		{#if stats.all.best > 0}
			<p class="text-xs text-[var(--casino-text-dim)] mt-3">Biggest win: <span class="font-black casino-neon-green tabular-nums">{signed(stats.all.best)}</span></p>
		{/if}
	</div>

	<div>
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-pink mb-3">Rounds</h3>
		{#if rounds.length === 0}
			<p class="text-sm text-[var(--casino-text-dim)]">Nothing played yet. The tables are waiting!</p>
		{:else}
			<div class="casino-panel overflow-hidden">
				{#each rounds as r (r.id)}
					<div class="flex items-center gap-3 px-3 py-2.5 border-b border-[var(--casino-gold-deep)]/60 last:border-b-0">
						<div class="min-w-0 flex-1">
							<p class="text-sm truncate">
								<span class="font-black {LABEL[r.kind].neon}">{LABEL[r.kind].text}</span> <span class="text-[var(--casino-text)]">· {r.detail}</span>
							</p>
							<p class="text-xs text-[var(--casino-text-dim)] tabular-nums">
								{weekdayLabel(r.day).slice(0, 3)}
								{timeLabel(r.hour, r.minute)} · {formatMoney(r.stake)} staked{r.online ? ' · online' : ''}
							</p>
						</div>
						<p class="text-sm font-black tabular-nums {neonGain(r.returned - r.stake)}">{signed(r.returned - r.stake)}</p>
					</div>
				{/each}
			</div>
			{#if more}
				<div class="flex justify-center mt-3">
					<button type="button" onclick={onMore} disabled={loading} class="casino-btn-alt">{loading ? 'Loading…' : 'Show more'}</button>
				</div>
			{/if}
		{/if}
	</div>
</div>
