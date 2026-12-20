<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { getLocation, hoursLabel } from '$lib/game/city';
	import {
		BET_LIMITS,
		BLACKJACK_HAND_MINUTES,
		CASINO_LOCATION_ID,
		ONLINE_CASINO_NAME,
		ROULETTE_SPIN_MINUTES,
		SLOT_SPIN_MINUTES,
		type CasinoGame
	} from '$lib/game/casino';
	import { neonGain, signed, type Hand, type Tally } from './shared';

	/** The front page: where you're playing, how you're doing, and the three games as lit signs. */
	let {
		atTables,
		session,
		allTime,
		stats,
		hand,
		onPlay
	}: {
		atTables: boolean;
		/** Up or down since the app (or page) was opened. */
		session: number;
		/** The life's casino tally (`games.casinoNet`). */
		allTime: number;
		stats: Record<CasinoGame | 'all', Tally>;
		hand: Hand | null;
		onPlay: (kind: CasinoGame) => void;
	} = $props();

	const casino = getLocation(CASINO_LOCATION_ID);

	const GAMES: { id: CasinoGame; label: string; glyph: string; blurb: string; minutes: number; neon: string; ring: string }[] = [
		{
			id: 'slots',
			label: 'Slots',
			glyph: '7',
			blurb: 'Three reels. Line up the sevens. Stars pay on their own!',
			minutes: SLOT_SPIN_MINUTES,
			neon: 'casino-neon-pink',
			ring: 'border-[var(--casino-pink)] shadow-[0_0_9px_color-mix(in_srgb,var(--casino-pink)_45%,transparent)]'
		},
		{
			id: 'roulette',
			label: 'Roulette',
			glyph: '◎',
			blurb: 'Red or black? Odd or even? Or bet it all on one number.',
			minutes: ROULETTE_SPIN_MINUTES,
			neon: 'casino-neon-cyan',
			ring: 'border-[var(--casino-cyan)] shadow-[0_0_9px_color-mix(in_srgb,var(--casino-cyan)_45%,transparent)]'
		},
		{
			id: 'blackjack',
			label: 'Blackjack',
			glyph: '♠',
			blurb: 'Beat the dealer to 21. Naturals pay 3 to 2.',
			minutes: BLACKJACK_HAND_MINUTES,
			neon: 'casino-neon-green',
			ring: 'border-[var(--casino-green)] shadow-[0_0_9px_color-mix(in_srgb,var(--casino-green)_45%,transparent)]'
		}
	];
</script>

<div class="space-y-5">
	<div class="casino-panel p-4">
		<p class="text-xs font-black uppercase tracking-[0.25em] casino-neon-pink">{atTables ? '♦ At the tables ♦' : '♦ Playing online ♦'}</p>
		<p class="mt-1 text-lg font-black casino-neon-gold">{atTables ? casino.name : ONLINE_CASINO_NAME}</p>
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

	<div class="grid gap-4 @2xl:grid-cols-3">
		{#each GAMES as g (g.id)}
			<button
				type="button"
				onclick={() => onPlay(g.id)}
				class="casino-panel p-4 text-left flex gap-4 items-start transition hover:scale-[1.02] hover:brightness-125"
			>
				<span
					class="w-14 h-14 rounded-2xl border-2 bg-[var(--casino-ink)] flex items-center justify-center text-3xl font-black flex-shrink-0 {g.ring} {g.neon}"
					aria-hidden="true">{g.glyph}</span
				>
				<span class="min-w-0 flex-1">
					<span class="flex items-baseline justify-between gap-2">
						<span class="text-xl font-black uppercase tracking-wider {g.neon}">{g.label}</span>
						{#if g.id === 'blackjack' && hand && hand.outcome === null}
							<span class="text-[0.65rem] font-black uppercase tracking-wider casino-neon-gold animate-pulse">Hand on the table!</span>
						{/if}
					</span>
					<span class="block text-sm text-[var(--casino-text)] mt-0.5">{g.blurb}</span>
					<span class="block text-xs text-[var(--casino-text-dim)] mt-2 tabular-nums">
						{formatMoney(BET_LIMITS[g.id].min)}–{formatMoney(BET_LIMITS[g.id].max)} · {g.minutes} min a round
					</span>
					{#if stats[g.id].rounds > 0}
						<span class="block text-xs mt-1 font-bold tabular-nums text-[var(--casino-text-dim)]">
							{stats[g.id].rounds}
							{stats[g.id].rounds === 1 ? 'round' : 'rounds'} ·
							<span class={neonGain(stats[g.id].net)}>{signed(stats[g.id].net)}</span>
						</span>
					{/if}
					<span class="mt-3 inline-block casino-btn !py-1.5 !px-4 text-xs">Play now</span>
				</span>
			</button>
		{/each}
	</div>
</div>
