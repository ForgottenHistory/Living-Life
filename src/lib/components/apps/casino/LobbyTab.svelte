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
	import { CARD, HEADING, gainClass, signed, type Hand, type Tally } from './shared';

	/** The front page: where you're playing, how you're doing, and the three games. */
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

	const GAMES: { id: CasinoGame; label: string; glyph: string; blurb: string; minutes: number }[] = [
		{ id: 'slots', label: 'Slots', glyph: '7', blurb: 'Three reels, one line. Stars pay on their own.', minutes: SLOT_SPIN_MINUTES },
		{ id: 'roulette', label: 'Roulette', glyph: '◎', blurb: 'European wheel. Colours, odd or even, dozens, a number.', minutes: ROULETTE_SPIN_MINUTES },
		{ id: 'blackjack', label: 'Blackjack', glyph: '♠', blurb: 'Beat the dealer to 21. Naturals pay 3:2.', minutes: BLACKJACK_HAND_MINUTES }
	];
</script>

<div class="space-y-5">
	<div class="{CARD} p-4">
		<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">{atTables ? 'At the tables' : 'Playing online'}</p>
		<p class="mt-1 font-semibold text-[var(--text-primary)]">{atTables ? casino.name : ONLINE_CASINO_NAME}</p>
		<p class="text-sm text-[var(--text-muted)] mt-1">
			{atTables
				? `Open ${hoursLabel(casino)}. People here may notice you after an hour at the tables.`
				: `The same games from your phone, any hour. ${casino.name} itself is open ${hoursLabel(casino)}.`}
		</p>
		<div class="grid grid-cols-2 gap-3 mt-4">
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">This session</p>
				<p class="text-lg font-semibold tabular-nums {gainClass(session)}">{signed(session)}</p>
			</div>
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">All time</p>
				<p class="text-lg font-semibold tabular-nums {gainClass(allTime)}">{signed(allTime)}</p>
			</div>
		</div>
	</div>

	<div>
		<h3 class={HEADING}>Games</h3>
		<div class="grid gap-3 @2xl:grid-cols-3">
			{#each GAMES as g (g.id)}
				<button
					type="button"
					onclick={() => onPlay(g.id)}
					class="{CARD} p-4 text-left flex gap-4 items-start hover:border-[var(--border-secondary)] hover:bg-[var(--bg-tertiary)] transition"
				>
					<span
						class="w-12 h-12 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-secondary)] flex items-center justify-center text-2xl font-bold text-[var(--text-primary)] flex-shrink-0"
						aria-hidden="true">{g.glyph}</span
					>
					<span class="min-w-0 flex-1">
						<span class="flex items-baseline justify-between gap-2">
							<span class="font-semibold text-[var(--text-primary)]">{g.label}</span>
							{#if g.id === 'blackjack' && hand && hand.outcome === null}
								<span class="text-xs text-[var(--warning)]">Hand on the table</span>
							{/if}
						</span>
						<span class="block text-sm text-[var(--text-muted)] mt-0.5">{g.blurb}</span>
						<span class="block text-xs text-[var(--text-muted)] mt-2 tabular-nums">
							{formatMoney(BET_LIMITS[g.id].min)}–{formatMoney(BET_LIMITS[g.id].max)} · {g.minutes} min a round
						</span>
						{#if stats[g.id].rounds > 0}
							<span class="block text-xs mt-1 tabular-nums text-[var(--text-secondary)]">
								{stats[g.id].rounds}
								{stats[g.id].rounds === 1 ? 'round' : 'rounds'} ·
								<span class={gainClass(stats[g.id].net)}>{signed(stats[g.id].net)}</span>
							</span>
						{/if}
					</span>
				</button>
			{/each}
		</div>
	</div>
</div>
