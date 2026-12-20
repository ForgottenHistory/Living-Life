<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { MINES_MAX, MINES_MIN, MINES_TILES, betProblem, minesMultiplier, minesProblem } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import WinBanner from './WinBanner.svelte';
	import * as sound from './sounds.svelte';
	import type { Board, Play } from './shared';

	/**
	 * Mines: a 5×5 board hides some bombs. Turn tiles for gems, each one
	 * raising the payout, and cash out before you hit a bomb.
	 */
	let { money, bet = $bindable(), busy, board, play }: { money: number; bet: number; busy: boolean; board: Board | null; play: Play } = $props();

	/** Quick picks for how many mines; any count in range can be typed. */
	const MINE_PICKS = [1, 3, 5, 10, 24];
	let mines = $state(3);

	let inPlay = $derived(board !== null && board.outcome === null);
	let issue = $derived(betProblem('mines', bet, money) ?? minesProblem(mines));
	/** The board shown: the one in play or just over, else an empty one. */
	let tiles = $derived(Array.from({ length: MINES_TILES }, (_, i) => i));
	/** How many rounds have ended here, to replay the banner on each. */
	let ended = $state(0);

	function tileState(i: number): 'hidden' | 'gem' | 'boom' | 'mine' | 'missed' {
		if (!board) return 'hidden';
		const mine = board.layout?.includes(i) ?? false;
		if (board.revealed.includes(i)) return mine ? 'boom' : 'gem';
		if (board.outcome) return mine ? 'mine' : 'missed';
		return 'hidden';
	}

	const TILE_CLASS = {
		hidden: 'bg-gradient-to-b from-[var(--casino-purple)] to-[var(--casino-bg-from)] border-[var(--casino-gold)] hover:brightness-150 hover:-translate-y-0.5',
		gem: 'bg-[var(--casino-ink)] border-[var(--casino-green)] shadow-[0_0_6px_color-mix(in_srgb,var(--casino-green)_45%,transparent)]',
		boom: 'bg-[var(--casino-red)] border-[var(--casino-gold-light)] shadow-[0_0_8px_color-mix(in_srgb,var(--casino-red)_50%,transparent)]',
		mine: 'bg-[var(--casino-ink)] border-[var(--casino-red)]/70 opacity-80',
		missed: 'bg-[var(--casino-ink)] border-[var(--casino-gold-deep)]/60 opacity-40'
	} as const;

	async function start() {
		sound.chip();
		await play('mines/start', { bet, mines });
	}

	async function reveal(tile: number) {
		const done = await play('mines/reveal', { tile });
		const next: Board | undefined = done?.board;
		if (!next) return;
		if (next.outcome === 'boom') {
			sound.boom();
			ended++;
		} else {
			sound.gem(next.revealed.length);
			// Every gem found: it cashed out by itself
			if (next.outcome === 'cashed') {
				ended++;
				setTimeout(() => sound.result((next.returned ?? 0) - next.stake, next.stake), 250);
			}
		}
	}

	async function cashOut() {
		const done = await play('mines/cashout');
		const next: Board | undefined = done?.board;
		if (!next) return;
		ended++;
		sound.result((next.returned ?? 0) - next.stake, next.stake);
	}
</script>

<div class="space-y-4">
	<!-- The settings stay put during a round (disabled), so the page doesn't jump -->
	<BetPicker kind="mines" bind:bet {money} disabled={busy || inPlay} />
	<div class="casino-panel p-4">
		<div class="flex items-baseline justify-between gap-3">
			<p class="font-black uppercase tracking-widest casino-neon-gold">Mines on the board</p>
			<p class="text-xs text-[var(--casino-text-dim)]">More mines, bigger payouts</p>
		</div>
		<div class="flex items-center gap-2 flex-wrap mt-3">
			{#each MINE_PICKS as n (n)}
				<button
					type="button"
					onclick={() => {
						mines = n;
						sound.click();
					}}
					disabled={busy || inPlay}
					aria-pressed={mines === n}
					class="w-11 h-11 rounded-full font-black tabular-nums border-2 transition disabled:opacity-50 {mines === n
						? 'bg-[var(--casino-red)] border-[var(--casino-gold-light)] scale-110'
						: 'bg-[var(--casino-ink)] border-[var(--casino-red)] hover:brightness-150'}"
				>
					{n}
				</button>
			{/each}
			<input
				type="number"
				min={MINES_MIN}
				max={MINES_MAX}
				step="1"
				bind:value={mines}
				disabled={busy || inPlay}
				aria-label="Mines"
				class="disabled:opacity-50 w-20 px-2 py-2 rounded-xl bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] text-[var(--casino-gold-light)] font-bold text-sm tabular-nums"
			/>
		</div>
		{#if !minesProblem(mines)}
			<p class="text-xs text-[var(--casino-text-dim)] mt-2 tabular-nums">
				First gem pays {minesMultiplier(mines, 1)}× · clear the board for {minesMultiplier(mines, MINES_TILES - mines)}×
			</p>
		{/if}
	</div>

	<div class="relative casino-felt p-4 space-y-4 overflow-hidden">
		{#if board}
			<div class="grid grid-cols-3 gap-2 text-center">
				<div class="rounded-lg bg-[var(--casino-ink)]/70 py-1.5">
					<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-gold-light)]/80">Mines</p>
					<p class="font-black tabular-nums">💣 {board.mines}</p>
				</div>
				<div class="rounded-lg bg-[var(--casino-ink)]/70 py-1.5">
					<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-gold-light)]/80">Gems</p>
					<p class="font-black tabular-nums">💎 {board.revealed.filter((t) => !board.layout?.includes(t)).length}/{MINES_TILES - board.mines}</p>
				</div>
				<div class="rounded-lg bg-[var(--casino-ink)]/70 py-1.5">
					<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-gold-light)]/80">{inPlay ? 'Next gem' : 'Paid'}</p>
					<p class="font-black tabular-nums casino-neon-gold">{inPlay ? `${board.next}×` : formatMoney(board.returned ?? 0)}</p>
				</div>
			</div>
		{/if}

		<div class="grid grid-cols-5 gap-2 max-w-sm mx-auto">
			{#each tiles as i (i)}
				{@const state = tileState(i)}
				<button
					type="button"
					onclick={() => reveal(i)}
					disabled={!inPlay || busy || state !== 'hidden'}
					aria-label={state === 'hidden' ? `Tile ${i + 1}` : state === 'gem' || state === 'missed' ? 'Gem' : 'Mine'}
					class="aspect-square rounded-xl border-2 flex items-center justify-center text-2xl @md:text-3xl transition {TILE_CLASS[state]} {!inPlay &&
					state === 'hidden'
						? 'opacity-60'
						: ''} disabled:cursor-default"
				>
					{#if state === 'gem' || state === 'missed'}<span class={state === 'gem' ? 'animate-slide-up' : ''}>💎</span>{:else if state === 'boom' || state === 'mine'}<span
							class={state === 'boom' ? 'animate-slide-up' : ''}>💣</span
						>{/if}
				</button>
			{/each}
		</div>

		<div class="min-h-16 flex items-center justify-center">
			{#if board && board.outcome}
				{#key ended}
					<WinBanner
						net={(board.returned ?? 0) - board.stake}
						stake={board.stake}
						label={board.outcome === 'boom' ? 'Boom!' : `Cashed out at ${board.multiplier}×`}
					/>
				{/key}
			{:else if inPlay && board}
				<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">
					{board.revealed.length === 0 ? 'Pick a tile…' : `${board.multiplier}× · ${formatMoney(Math.round(board.stake * board.multiplier * 100) / 100)} if you stop now`}
				</p>
			{:else}
				<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">Find the gems. Dodge the bombs.</p>
			{/if}
		</div>

		<div class="flex justify-center">
			{#if inPlay && board}
				<button type="button" onclick={cashOut} disabled={busy || board.revealed.length === 0} class="casino-btn casino-btn-pulse text-lg">
					Cash out · {formatMoney(Math.round(board.stake * board.multiplier * 100) / 100)}
				</button>
			{:else}
				<button type="button" onclick={start} disabled={busy || issue !== null} class="casino-btn casino-btn-pulse text-lg">
					Start · {formatMoney(bet)}
				</button>
			{/if}
		</div>
		{#if !inPlay && issue && !betProblem('mines', bet, money)}
			<p class="text-center text-xs font-semibold casino-neon-red">{issue}</p>
		{/if}
	</div>
</div>
