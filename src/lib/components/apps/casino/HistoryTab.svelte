<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import { GAME_LABEL } from '$lib/game/casino';
	import GameIcon from './GameIcon.svelte';
	import { GAME_NEON, neonGain, signed, type Round } from './shared';

	/** Every round kept, newest first (the totals are on the VIP & stats screen). */
	let { rounds, more, loading, onMore }: { rounds: Round[]; more: boolean; loading: boolean; onMore: () => void } = $props();
</script>

<div class="space-y-5">
	<div>
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-pink mb-3">Rounds</h3>
		{#if rounds.length === 0}
			<p class="text-sm text-[var(--casino-text-dim)]">Nothing played yet. The tables are waiting!</p>
		{:else}
			<div class="casino-panel overflow-hidden">
				{#each rounds as r (r.id)}
					<div class="flex items-center gap-3 px-3 py-2.5 border-b border-[var(--casino-gold-deep)]/60 last:border-b-0">
						<div class="min-w-0 flex-1">
							<p class="text-sm flex items-center gap-1.5 min-w-0">
								<GameIcon kind={r.kind} class="w-4 h-4 flex-shrink-0 {GAME_NEON[r.kind]}" />
								<span class="font-black {GAME_NEON[r.kind]}">{GAME_LABEL[r.kind]}</span> <span class="truncate text-[var(--casino-text)]">· {r.detail}</span>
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
