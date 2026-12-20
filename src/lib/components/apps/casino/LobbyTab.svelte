<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { getLocation, hoursLabel } from '$lib/game/city';
	import {
		BET_LIMITS,
		CASINO_GAMES,
		CASINO_LOCATION_ID,
		GAME_LABEL,
		ONLINE_CASINO_NAME,
		vipStatus,
		type CasinoGame
	} from '$lib/game/casino';
	import GameIcon from './GameIcon.svelte';
	import VipBadge from './VipBadge.svelte';
	import { GAME_NEON, neonGain, signed, type Board, type Hand, type Rocket, type Tally } from './shared';

	/** The front page: where you're playing, your VIP level, and every game as a lit icon tile. */
	let {
		atTables,
		session,
		allTime,
		stats,
		hand,
		board,
		rocket,
		onOpen
	}: {
		atTables: boolean;
		/** Up or down since the app (or page) was opened. */
		session: number;
		/** The life's casino tally (`games.casinoNet`). */
		allTime: number;
		stats: Record<CasinoGame | 'all', Tally>;
		hand: Hand | null;
		board: Board | null;
		rocket: Rocket | null;
		onOpen: (screen: CasinoGame | 'stats' | 'history') => void;
	} = $props();

	const casino = getLocation(CASINO_LOCATION_ID);

	/** The ring round each game's icon, in its neon colour. */
	const RING: Record<CasinoGame, string> = {
		slots: 'border-[var(--casino-pink)]',
		roulette: 'border-[var(--casino-cyan)]',
		blackjack: 'border-[var(--casino-green)]',
		mines: 'border-[var(--casino-gold)]',
		crash: 'border-[var(--casino-red)]'
	};
	const BLURB: Record<CasinoGame, string> = {
		slots: 'Line up the 7s',
		roulette: 'Red or black?',
		blackjack: 'Beat the dealer',
		mines: 'Dodge the bombs',
		crash: 'Cash out in time'
	};

	let vip = $derived(vipStatus(stats.all.staked));

	/** A game with a round left open: shown on its tile. */
	function waiting(g: CasinoGame): string | null {
		if (g === 'blackjack' && hand && hand.outcome === null) return 'Hand on the table!';
		if (g === 'mines' && board && board.outcome === null) return 'Board open!';
		if (g === 'crash' && rocket && rocket.outcome === null) return 'In the air!';
		return null;
	}
</script>

<div class="space-y-5">
	<div class="casino-panel p-4">
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0">
				<p class="text-xs font-black uppercase tracking-[0.25em] casino-neon-pink">{atTables ? '♦ At the tables ♦' : '♦ Playing online ♦'}</p>
				<p class="mt-1 text-lg font-black casino-neon-gold">{atTables ? casino.name : ONLINE_CASINO_NAME}</p>
			</div>
			<button type="button" onclick={() => onOpen('stats')} class="flex-shrink-0 transition hover:scale-105" title="VIP & stats">
				<VipBadge level={vip.current} />
			</button>
		</div>
		<p class="text-sm text-[var(--casino-text-dim)] mt-1">
			{atTables
				? `Open ${hoursLabel(casino)}. People here may notice you after an hour at the tables.`
				: `The same games from your phone, any hour. ${casino.name} itself is open ${hoursLabel(casino)}.`}
		</p>
		<div class="grid grid-cols-2 gap-3 mt-4">
			<div class="rounded-xl bg-[var(--casino-ink)] border border-[var(--casino-gold-deep)] p-3">
				<p class="text-[0.65rem] font-black uppercase tracking-widest text-[var(--casino-gold-light)]">This session</p>
				<p class="text-xl font-black tabular-nums {neonGain(session)}">{signed(session)}</p>
			</div>
			<div class="rounded-xl bg-[var(--casino-ink)] border border-[var(--casino-gold-deep)] p-3">
				<p class="text-[0.65rem] font-black uppercase tracking-widest text-[var(--casino-gold-light)]">All time</p>
				<p class="text-xl font-black tabular-nums {neonGain(allTime)}">{signed(allTime)}</p>
			</div>
		</div>
	</div>

	<div class="grid grid-cols-2 @md:grid-cols-3 gap-3">
		{#each CASINO_GAMES as g (g)}
			{@const note = waiting(g)}
			<button
				type="button"
				onclick={() => onOpen(g)}
				class="casino-panel p-3 flex flex-col items-center text-center gap-1.5 transition hover:scale-[1.04] hover:brightness-125"
			>
				<span class="w-16 h-16 rounded-2xl border-2 bg-[var(--casino-ink)] flex items-center justify-center {RING[g]} {GAME_NEON[g]}">
					<GameIcon kind={g} class="w-10 h-10" />
				</span>
				<span class="text-base font-black uppercase tracking-wider {GAME_NEON[g]}">{GAME_LABEL[g]}</span>
				{#if note}
					<span class="text-[0.65rem] font-black uppercase tracking-wider casino-neon-gold animate-pulse">{note}</span>
				{:else}
					<span class="text-xs text-[var(--casino-text)]">{BLURB[g]}</span>
				{/if}
				<span class="text-[0.65rem] text-[var(--casino-text-dim)] tabular-nums">
					{formatMoney(BET_LIMITS[g].min)}–{formatMoney(BET_LIMITS[g].max)}{#if stats[g].rounds > 0}{' · '}<span class={neonGain(stats[g].net)}
							>{signed(stats[g].net)}</span
						>{/if}
				</span>
			</button>
		{/each}
		<button
			type="button"
			onclick={() => onOpen('stats')}
			class="casino-panel p-3 flex flex-col items-center text-center gap-1.5 transition hover:scale-[1.04] hover:brightness-125"
		>
			<span class="w-16 h-16 rounded-2xl border-2 border-[var(--casino-purple)] bg-[var(--casino-ink)] flex items-center justify-center casino-neon-pink">
				<GameIcon kind="stats" class="w-10 h-10" />
			</span>
			<span class="text-base font-black uppercase tracking-wider casino-neon-pink">VIP</span>
			<span class="text-xs text-[var(--casino-text)]">Level & stats</span>
		</button>
	</div>

	<button
		type="button"
		onclick={() => onOpen('history')}
		class="w-full casino-panel px-4 py-3 flex items-center gap-3 transition hover:brightness-125"
	>
		<GameIcon kind="history" class="w-6 h-6 casino-neon-cyan" />
		<span class="font-black uppercase tracking-wider casino-neon-cyan">History</span>
		<span class="ml-auto text-xs text-[var(--casino-text-dim)] tabular-nums">{stats.all.rounds} {stats.all.rounds === 1 ? 'round' : 'rounds'}</span>
	</button>
</div>
