<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { CASINO_GAMES, GAME_LABEL, VIP_LEVELS, vipStatus, type CasinoGame } from '$lib/game/casino';
	import VipBadge from './VipBadge.svelte';
	import GameIcon from './GameIcon.svelte';
	import { neonGain, signed, type Tally } from './shared';

	/** Your VIP level and the ladder up, then the numbers: every game's rounds, staked, returned and net. */
	let { stats, allTime }: { stats: Record<CasinoGame | 'all', Tally>; allTime: number } = $props();

	let vip = $derived(vipStatus(stats.all.staked));

	/** What came back to you, as a share of what you staked. */
	function returnRate(t: Tally): string {
		return t.staked > 0 ? `${Math.round(((t.staked + t.net) / t.staked) * 100)}%` : '–';
	}

	/** The game you've played most. */
	let favourite = $derived(CASINO_GAMES.reduce<CasinoGame | null>((best, g) => (stats[g].rounds > (best ? stats[best].rounds : 0) ? g : best), null));
</script>

<div class="space-y-5">
	<div class="casino-panel p-5 text-center">
		<p class="text-xs font-black uppercase tracking-[0.3em] casino-neon-pink">Your status</p>
		<div class="mt-3"><VipBadge level={vip.current} class="px-5 py-2 text-lg @md:text-xl" /></div>
		{#if vip.next}
			<div class="mt-4 h-3 rounded-full bg-[var(--casino-ink)] border border-[var(--casino-gold-deep)] overflow-hidden">
				<div
					class="casino-vip h-full rounded-full !border-0"
					style="width: {Math.max(2, vip.progress * 100)}%; --vip: var(--casino-vip-{vip.next.tier}); --vip-deep: var(--casino-vip-{vip.next.tier}-deep)"
				></div>
			</div>
			<p class="mt-2 text-sm tabular-nums">
				<span class="font-black casino-neon-gold">{formatMoney(vip.next.wagered - stats.all.staked)}</span> more in bets to
				<span class="font-black">VIP {vip.next.level} · {vip.next.name}</span>
			</p>
		{:else}
			<p class="mt-3 text-sm font-black casino-neon-gold">The top of the ladder. The house knows your name.</p>
		{/if}
		<p class="mt-1 text-xs text-[var(--casino-text-dim)]">Every dollar you bet counts, win or lose.</p>
	</div>

	<div class="casino-panel p-4">
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-gold mb-3">The VIP ladder</h3>
		<div class="space-y-2">
			{#each VIP_LEVELS.slice(1) as level (level.level)}
				{@const reached = vip.current.level >= level.level}
				<div class="flex items-center gap-3 {reached ? '' : 'opacity-50'}">
					<VipBadge {level} class="px-3 py-1 text-[0.65rem]" />
					<span class="flex-1 border-b border-dashed border-[var(--casino-gold-deep)]/60"></span>
					<span class="text-sm font-bold tabular-nums">{formatMoney(level.wagered)}</span>
					<span class="w-5 text-center font-black {reached ? 'casino-neon-green' : 'text-[var(--casino-text-dim)]'}">{reached ? '✓' : '○'}</span>
				</div>
			{/each}
		</div>
	</div>

	<div class="grid grid-cols-2 @md:grid-cols-4 gap-3">
		{#each [{ label: 'Total bet', value: formatMoney(stats.all.staked), cls: 'casino-neon-gold' }, { label: 'Rounds', value: String(stats.all.rounds), cls: 'casino-neon-cyan' }, { label: 'Biggest win', value: stats.all.best > 0 ? signed(stats.all.best) : '–', cls: 'casino-neon-green' }, { label: 'All time', value: signed(allTime), cls: neonGain(allTime) }] as tile (tile.label)}
			<div class="casino-panel p-3 text-center">
				<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-text-dim)]">{tile.label}</p>
				<p class="text-lg font-black tabular-nums {tile.cls}">{tile.value}</p>
			</div>
		{/each}
	</div>

	<div class="casino-panel p-4">
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-gold mb-3">Game by game</h3>
		<div class="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 gap-y-2 text-sm tabular-nums items-center">
			<span></span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Rounds</span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Returned</span>
			<span class="text-xs text-[var(--casino-text-dim)] text-right">Net</span>
			{#each CASINO_GAMES as g (g)}
				<span class="font-bold flex items-center gap-2"
					><GameIcon kind={g} class="w-4 h-4 text-[var(--casino-gold-light)]" />{GAME_LABEL[g]}{#if g === favourite}<span
							class="text-[0.6rem] casino-neon-pink">★ fave</span
						>{/if}</span
				>
				<span class="text-right text-[var(--casino-text-dim)]">{stats[g].rounds}</span>
				<span class="text-right text-[var(--casino-text-dim)]">{returnRate(stats[g])}</span>
				<span class="text-right font-bold {neonGain(stats[g].net)}">{signed(stats[g].net)}</span>
			{/each}
			<span class="pt-2 border-t border-[var(--casino-gold-deep)] font-black">All games</span>
			<span class="pt-2 border-t border-[var(--casino-gold-deep)] text-right text-[var(--casino-text-dim)]">{stats.all.rounds}</span>
			<span class="pt-2 border-t border-[var(--casino-gold-deep)] text-right text-[var(--casino-text-dim)]">{returnRate(stats.all)}</span>
			<span class="pt-2 border-t border-[var(--casino-gold-deep)] text-right font-black {neonGain(stats.all.net)}">{signed(stats.all.net)}</span>
		</div>
	</div>
</div>
