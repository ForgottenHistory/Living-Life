<script lang="ts">
	import type { PageData } from './$types';
	import { goto } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import { durationLabel } from '$lib/game/clock';
	import { getLocation, hoursLabel, isOpenAt } from '$lib/game/city';
	import {
		BET_LIMITS,
		BLACKJACK_HAND_MINUTES,
		CASINO_LOCATION_ID,
		OUTCOME_LABEL,
		REEL,
		ROULETTE_NUMBERS,
		ROULETTE_SPIN_MINUTES,
		SLOT_ONE_STAR,
		SLOT_SPIN_MINUTES,
		SLOT_TRIPLES,
		SLOT_TWO_STARS,
		betProblem,
		cardRank,
		cardSuit,
		glyphOf,
		handValue,
		isRedSuit,
		rouletteBetLabel,
		rouletteColour,
		type CasinoGame,
		type RouletteBet,
		type SlotSymbol
	} from '$lib/game/casino';

	/**
	 * The casino floor: slots, roulette and blackjack, against the server's
	 * dice. Each round moves the clock a few minutes; the header keeps the
	 * time and your cash, and "Tonight" what you're up or down since you sat
	 * down.
	 */
	let { data }: { data: PageData } = $props();

	type Hand = NonNullable<PageData['hand']>;

	const casino = getLocation(CASINO_LOCATION_ID);

	let game = $state(data.game);
	let hand = $state<Hand | null>(data.hand);
	let tab = $state<CasinoGame>(data.hand && !data.hand.outcome ? 'blackjack' : 'slots');
	let bets = $state<Record<CasinoGame, number>>({ slots: 5, roulette: 10, blackjack: 20 });
	let busy = $state(false);
	let error = $state<string | null>(null);
	let passedOut = $state<number | null>(null);
	// Money when you sat down, for "Tonight"
	const startMoney = data.game.money;
	let tonight = $derived(Math.round((game.money - startMoney) * 100) / 100);
	let open = $derived(isOpenAt(casino, game.hour));
	let handInPlay = $derived(hand !== null && hand.outcome === null);

	const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const SPIN_MS = 900;
	const WHEEL_MS = 1400;
	const FRAME_MS = 70;

	// Slots
	let reels = $state<SlotSymbol[]>(['seven', 'seven', 'seven']);
	let spinning = $state(false);
	let slotResult = $state<{ payout: number; net: number } | null>(null);

	// Roulette
	let pickKind = $state<RouletteBet['kind']>('red');
	let pickDozen = $state<1 | 2 | 3>(1);
	let pickNumber = $state(17);
	let wheel = $state<number | null>(null);
	let wheelResult = $state<{ won: boolean; payout: number; net: number } | null>(null);
	let pick = $derived<RouletteBet>(
		pickKind === 'dozen' ? { kind: 'dozen', dozen: pickDozen } : pickKind === 'number' ? { kind: 'number', number: pickNumber } : { kind: pickKind }
	);

	function signed(n: number): string {
		return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
	}

	function gainClass(n: number): string {
		return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
	}

	async function post(path: string, body: object = {}): Promise<any | null> {
		error = null;
		try {
			const res = await fetch(`/api/games/${game.id}/casino/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await res.json();
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			return result;
		} catch {
			error = 'Could not reach the server';
			return null;
		}
	}

	/** Show the result's clock and cash; passing out ends the night. */
	function apply(result: { game: typeof game; passedOut: number | null; hand?: Hand | null }) {
		game = result.game;
		if (result.hand !== undefined) hand = result.hand;
		if (result.passedOut) passedOut = result.passedOut;
	}

	const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

	async function spinSlots() {
		busy = true;
		slotResult = null;
		const request = post('slots', { bet: bets.slots });
		if (!reducedMotion()) {
			spinning = true;
			const until = performance.now() + SPIN_MS;
			while (performance.now() < until) {
				reels = [0, 1, 2].map(() => REEL[Math.floor(Math.random() * REEL.length)].symbol);
				await sleep(FRAME_MS);
			}
		}
		const result = await request;
		spinning = false;
		if (result) {
			reels = result.line;
			slotResult = { payout: result.payout, net: result.net };
			apply(result);
		}
		busy = false;
	}

	async function spinWheel() {
		busy = true;
		wheelResult = null;
		const request = post('roulette', { bet: bets.roulette, pick });
		if (!reducedMotion()) {
			const until = performance.now() + WHEEL_MS;
			let delay = FRAME_MS;
			while (performance.now() < until) {
				wheel = Math.floor(Math.random() * ROULETTE_NUMBERS);
				await sleep(delay);
				delay *= 1.08;
			}
		}
		const result = await request;
		if (result) {
			wheel = result.number;
			wheelResult = { won: result.won, payout: result.payout, net: result.net };
			apply(result);
		} else wheel = null;
		busy = false;
	}

	async function blackjack(action: 'deal' | 'hit' | 'stand' | 'double') {
		busy = true;
		const result = await post(`blackjack/${action}`, action === 'deal' ? { bet: bets.blackjack } : {});
		if (result) apply(result);
		busy = false;
	}

	const TABS: { id: CasinoGame; label: string; minutes: number }[] = [
		{ id: 'slots', label: 'Slots', minutes: SLOT_SPIN_MINUTES },
		{ id: 'roulette', label: 'Roulette', minutes: ROULETTE_SPIN_MINUTES },
		{ id: 'blackjack', label: 'Blackjack', minutes: BLACKJACK_HAND_MINUTES }
	];

	const CHIPS: Record<CasinoGame, number[]> = {
		slots: [1, 5, 10, 25, 50, 100],
		roulette: [5, 10, 25, 50, 100, 250, 500],
		blackjack: [10, 20, 50, 100, 250, 500]
	};

	const ROULETTE_PICKS: { kind: RouletteBet['kind']; label: string; pays: string }[] = [
		{ kind: 'red', label: 'Red', pays: '1:1' },
		{ kind: 'black', label: 'Black', pays: '1:1' },
		{ kind: 'odd', label: 'Odd', pays: '1:1' },
		{ kind: 'even', label: 'Even', pays: '1:1' },
		{ kind: 'dozen', label: 'Dozen', pays: '2:1' },
		{ kind: 'number', label: 'Number', pays: '35:1' }
	];

	const DOZENS = [1, 2, 3] as const;

	const POCKET: Record<'red' | 'black' | 'green', string> = {
		red: 'bg-[var(--error)] text-[var(--text-primary)]',
		black: 'bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)]',
		green: 'bg-[var(--success)] text-[var(--on-accent)]'
	};

	let betIssue = $derived(betProblem(tab, bets[tab], game.money));
</script>

<svelte:head><title>{casino.name} · Living Life</title></svelte:head>

{#snippet card(c: string | null)}
	{#if c}
		<div
			class="w-14 h-20 rounded-lg bg-[var(--text-primary)] flex flex-col items-center justify-center font-bold shadow-lg {isRedSuit(c)
				? 'text-[var(--error)]'
				: 'text-[var(--on-accent)]'}"
		>
			<span class="text-lg leading-none">{cardRank(c)}</span>
			<span class="text-xl leading-none">{cardSuit(c)}</span>
		</div>
	{:else}
		<div class="w-14 h-20 rounded-lg bg-[var(--bg-tertiary)] border-2 border-[var(--border-secondary)] shadow-lg" aria-label="Face down"></div>
	{/if}
{/snippet}

<MainLayout user={data.user} currentPath="/casino">
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title={casino.name} subtitle="Open {hoursLabel(casino)} · the house always wins, eventually" clock={game} money={game.money}>
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Tonight</p>
				<p class="text-xl font-semibold tabular-nums {gainClass(tonight)}">{signed(tonight)}</p>
			</div>
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			<div class="max-w-3xl mx-auto space-y-6">
				{#if passedOut}
					<div class="p-6 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-sm text-[var(--text-primary)] space-y-3">
						<p>You passed out at the table. You woke up {durationLabel(passedOut)} later, far from the casino.</p>
						<button onclick={() => goto('/city')} class={PRIMARY_BUTTON}>Back to the city</button>
					</div>
				{:else if !open && !handInPlay}
					<div class="p-6 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-sm text-[var(--text-primary)] space-y-3">
						<p>The tables are closing. Security walks you to the door: {casino.name} is open {hoursLabel(casino)}.</p>
						<a href="/city" class={PRIMARY_BUTTON + ' inline-block'}>Back to the city</a>
					</div>
				{:else}
					<!-- Game tabs -->
					<div class="flex gap-2 flex-wrap">
						{#each TABS as t (t.id)}
							<button
								onclick={() => (tab = t.id)}
								disabled={busy || (handInPlay && t.id !== 'blackjack')}
								class="px-4 py-2 rounded-xl text-sm font-medium transition disabled:opacity-40 {tab === t.id
									? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
									: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--border-primary)]'}"
							>
								{t.label}
								<span class="ml-1 text-xs opacity-70">{t.minutes} min</span>
							</button>
						{/each}
					</div>

					{#if error}
						<div class="p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm">{error}</div>
					{/if}

					<!-- The bet -->
					{#if !(tab === 'blackjack' && handInPlay)}
						<div class="p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
							<div class="flex items-center justify-between gap-4 flex-wrap">
								<div>
									<p class="font-semibold text-[var(--text-primary)]">Bet</p>
									<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
										{formatMoney(BET_LIMITS[tab].min)}–{formatMoney(BET_LIMITS[tab].max)}
									</p>
								</div>
								<div class="flex items-center gap-2 flex-wrap">
									{#each CHIPS[tab] as chip (chip)}
										<button
											onclick={() => (bets[tab] = chip)}
											disabled={busy}
											class="w-12 h-12 rounded-full text-sm font-semibold tabular-nums border-2 transition {bets[tab] === chip
												? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
												: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border-[var(--border-secondary)] hover:border-[var(--accent-primary)]'}"
										>
											{chip}
										</button>
									{/each}
									<input
										type="number"
										min={BET_LIMITS[tab].min}
										max={BET_LIMITS[tab].max}
										step="1"
										bind:value={bets[tab]}
										aria-label="Bet"
										class="w-20 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm tabular-nums"
									/>
								</div>
							</div>
							{#if betIssue}
								<p class="text-xs text-[var(--error)] mt-2">{betIssue}</p>
							{/if}
						</div>
					{/if}

					{#if tab === 'slots'}
						<div class="p-6 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] space-y-5">
							<div class="flex justify-center gap-3">
								{#each reels as symbol, i (i)}
									<div
										class="w-24 h-28 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-secondary)] flex items-center justify-center text-5xl font-bold text-[var(--text-primary)] {spinning
											? 'opacity-60'
											: ''}"
									>
										{glyphOf(symbol)}
									</div>
								{/each}
							</div>
							<div class="text-center min-h-6">
								{#if slotResult}
									<p class="text-lg font-semibold tabular-nums {gainClass(slotResult.net)}">
										{slotResult.payout > 0 ? `Pays ${formatMoney(slotResult.payout)}` : 'Nothing'} · {signed(slotResult.net)}
									</p>
								{/if}
							</div>
							<div class="flex justify-center">
								<button onclick={spinSlots} disabled={busy || betIssue !== null} class={PRIMARY_BUTTON}>
									{spinning ? 'Spinning…' : `Spin · ${formatMoney(bets.slots)}`}
								</button>
							</div>
							<div>
								<h3 class={SECTION_HEADING}>Pays (times the bet)</h3>
								<div class="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-1 mt-2 text-sm tabular-nums text-[var(--text-secondary)]">
									{#each REEL.slice().reverse() as r (r.symbol)}
										<span>{r.glyph} {r.glyph} {r.glyph} · {SLOT_TRIPLES[r.symbol]}×</span>
									{/each}
									<span>Two ★ · {SLOT_TWO_STARS}×</span>
									<span>One ★ · {SLOT_ONE_STAR}×</span>
								</div>
							</div>
						</div>
					{:else if tab === 'roulette'}
						<div class="p-6 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] space-y-5">
							<div class="flex justify-center">
								<div
									class="w-28 h-28 rounded-full flex items-center justify-center text-4xl font-bold tabular-nums {wheel === null
										? 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border border-[var(--border-secondary)]'
										: POCKET[rouletteColour(wheel)]}"
								>
									{wheel ?? '–'}
								</div>
							</div>
							<div class="text-center min-h-6">
								{#if wheelResult && wheel !== null}
									<p class="text-lg font-semibold tabular-nums {gainClass(wheelResult.net)}">
										{wheel}
										{rouletteColour(wheel)} · {wheelResult.won ? `Pays ${formatMoney(wheelResult.payout)}` : 'Lost'} · {signed(wheelResult.net)}
									</p>
								{/if}
							</div>
							<div class="flex gap-2 flex-wrap justify-center">
								{#each ROULETTE_PICKS as p (p.kind)}
									<button
										onclick={() => (pickKind = p.kind)}
										disabled={busy}
										class="px-4 py-2 rounded-xl text-sm font-medium transition {pickKind === p.kind
											? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
											: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--border-primary)]'}"
									>
										{p.label} <span class="text-xs opacity-70">{p.pays}</span>
									</button>
								{/each}
							</div>
							{#if pickKind === 'dozen'}
								<div class="flex gap-2 justify-center">
									{#each DOZENS as d (d)}
										<button
											onclick={() => (pickDozen = d)}
											class="px-4 py-2 rounded-xl text-sm tabular-nums transition {pickDozen === d
												? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
												: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)]'}"
										>
											{(d - 1) * 12 + 1}–{d * 12}
										</button>
									{/each}
								</div>
							{:else if pickKind === 'number'}
								<div class="flex items-center gap-2 justify-center text-sm text-[var(--text-secondary)]">
									<label for="roulette-number">Number (0–{ROULETTE_NUMBERS - 1})</label>
									<input
										id="roulette-number"
										type="number"
										min="0"
										max={ROULETTE_NUMBERS - 1}
										step="1"
										bind:value={pickNumber}
										class="w-20 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] tabular-nums"
									/>
								</div>
							{/if}
							<div class="flex justify-center">
								<button onclick={spinWheel} disabled={busy || betIssue !== null} class={PRIMARY_BUTTON}>
									{busy ? 'Spinning…' : `Spin · ${formatMoney(bets.roulette)} on ${rouletteBetLabel(pick)}`}
								</button>
							</div>
						</div>
					{:else}
						<div class="p-6 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] space-y-5">
							{#if hand}
								<div>
									<h3 class={SECTION_HEADING}>
										Dealer{hand.outcome ? ` · ${handValue(hand.dealer.filter((c): c is string => c !== null)).total}` : ''}
									</h3>
									<div class="flex gap-2 mt-2 flex-wrap">
										{#each hand.dealer as c, i (i)}{@render card(c)}{/each}
									</div>
								</div>
								<div>
									<h3 class={SECTION_HEADING}>
										You · {handValue(hand.player).total}{hand.doubled ? ' · doubled' : ''} · {formatMoney(hand.stake)} staked
									</h3>
									<div class="flex gap-2 mt-2 flex-wrap">
										{#each hand.player as c, i (i)}{@render card(c)}{/each}
									</div>
								</div>
								{#if hand.outcome}
									<p class="text-lg font-semibold tabular-nums {gainClass((hand.returned ?? 0) - hand.stake)}">
										{OUTCOME_LABEL[hand.outcome]} · {signed((hand.returned ?? 0) - hand.stake)}
									</p>
								{/if}
							{:else}
								<p class="text-sm text-[var(--text-muted)]">
									Dealer stands on 17. Blackjack pays 3:2. Double on your first two cards.
								</p>
							{/if}
							<div class="flex gap-2 flex-wrap">
								{#if handInPlay && hand}
									<button onclick={() => blackjack('hit')} disabled={busy} class={PRIMARY_BUTTON}>Hit</button>
									<button onclick={() => blackjack('stand')} disabled={busy} class={SECONDARY_BUTTON}>Stand</button>
									{#if hand.player.length === 2}
										<button onclick={() => blackjack('double')} disabled={busy || game.money < hand.stake} class={SECONDARY_BUTTON}>
											Double · {formatMoney(hand.stake)}
										</button>
									{/if}
								{:else}
									<button onclick={() => blackjack('deal')} disabled={busy || betIssue !== null} class={PRIMARY_BUTTON}>
										{busy ? 'Dealing…' : `Deal · ${formatMoney(bets.blackjack)}`}
									</button>
								{/if}
							</div>
						</div>
					{/if}
				{/if}
			</div>
		</div>
	</div>
</MainLayout>
