<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { getLocation, hoursLabel, isOpenAt } from '$lib/game/city';
	import { CASINO_LOCATION_ID, ONLINE_CASINO_NAME, type CasinoGame } from '$lib/game/casino';
	import LobbyTab from './casino/LobbyTab.svelte';
	import SlotsTab from './casino/SlotsTab.svelte';
	import RouletteTab from './casino/RouletteTab.svelte';
	import BlackjackTab from './casino/BlackjackTab.svelte';
	import HistoryTab from './casino/HistoryTab.svelte';
	import { gainClass, signed, type CasinoData, type Hand, type Round, type Tally } from './casino/shared';

	/**
	 * The casino app: the Gilded Ace's slots, roulette and blackjack, at its
	 * tables (the /casino page, while you're there) or online from the phone,
	 * anywhere and at any hour. Each round moves the clock a few minutes
	 * (you can pass out over it); History keeps every round and the totals.
	 */
	let {
		data,
		embedded = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app/casino). */
		data: CasinoData;
		/** Inside the phone: no page header, and always online when not at the tables. */
		embedded?: boolean;
	} = $props();

	const TABS = [
		{ id: 'lobby', label: 'Lobby' },
		{ id: 'slots', label: 'Slots' },
		{ id: 'roulette', label: 'Roulette' },
		{ id: 'blackjack', label: 'Blackjack' },
		{ id: 'history', label: 'History' }
	] as const;
	type Tab = (typeof TABS)[number]['id'];

	const casino = getLocation(CASINO_LOCATION_ID);

	// The app keeps its own copy from here on: every round returns the life as it is now
	// svelte-ignore state_referenced_locally
	let game = $state(data.game);
	// svelte-ignore state_referenced_locally
	let hand = $state<Hand | null>(data.hand);
	// svelte-ignore state_referenced_locally
	let rounds = $state<Round[]>(data.history.rounds);
	// svelte-ignore state_referenced_locally
	let more = $state(data.history.more);
	// svelte-ignore state_referenced_locally
	let stats = $state<Record<CasinoGame | 'all', Tally>>(data.stats);
	// svelte-ignore state_referenced_locally
	const startMoney = data.game.money;
	// svelte-ignore state_referenced_locally
	let tab = $state<Tab>(data.hand && !data.hand.outcome ? 'blackjack' : 'lobby');
	let bets = $state<Record<CasinoGame, number>>({ slots: 5, roulette: 10, blackjack: 20 });
	let busy = $state(false);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);
	let passedOut = $state<number | null>(null);

	let session = $derived(Math.round((game.money - startMoney) * 100) / 100);
	let atTables = $derived(game.locationId === CASINO_LOCATION_ID && isOpenAt(casino, game.hour));
	let handInPlay = $derived(hand !== null && hand.outcome === null);
	// The page is the casino floor: once it closes (and no hand's on the table) you're shown out
	let closed = $derived(!embedded && !atTables && !handInPlay);

	function go(next: Tab) {
		tab = next;
		error = null;
	}

	/** Add a finished round to the history and the totals. */
	function keep(round: Round) {
		rounds = [round, ...rounds];
		const net = Math.round((round.returned - round.stake) * 100) / 100;
		const add = (t: Tally): Tally => ({
			rounds: t.rounds + 1,
			staked: Math.round((t.staked + round.stake) * 100) / 100,
			net: Math.round((t.net + net) * 100) / 100,
			best: Math.max(t.best, net)
		});
		stats = { ...stats, [round.kind]: add(stats[round.kind]), all: add(stats.all) };
	}

	async function play(path: string, body: object = {}) {
		if (busy) return null;
		busy = true;
		error = null;
		try {
			const res = await fetch(`/api/games/${game.id}/casino/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await res.json().catch(() => ({}));
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			game = result.game;
			if (result.hand !== undefined) hand = result.hand;
			if (result.round) keep(result.round);
			if (result.passedOut) passedOut = result.passedOut;
			// The clock and cash moved: the phone and the page behind it catch up
			// (the app keeps its own copy, so their fresh data doesn't reset it)
			if (embedded) invalidateAll();
			return result;
		} catch {
			error = 'Could not reach the server';
			return null;
		} finally {
			busy = false;
		}
	}

	async function loadMore() {
		const last = rounds[rounds.length - 1];
		if (!last || loadingMore) return;
		loadingMore = true;
		try {
			const res = await fetch(`/api/games/${game.id}/casino/history`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ before: last.id })
			});
			const result = await res.json().catch(() => ({}));
			if (!res.ok) {
				error = result.error ?? 'Failed to load more rounds';
				return;
			}
			rounds = [...rounds, ...result.rounds];
			more = result.more;
		} catch {
			error = 'Could not reach the server';
		} finally {
			loadingMore = false;
		}
	}
</script>

{#snippet content()}
	<div class="@container">
		<div class="max-w-3xl mx-auto">
			{#if passedOut}
				<div class="p-5 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-sm text-[var(--text-primary)] space-y-3" role="alert">
					<p>
						{atTables || !embedded ? 'You passed out at the table.' : 'You passed out over your phone.'} You woke up {durationLabel(passedOut)} later.
					</p>
					{#if !embedded}
						<button type="button" onclick={() => goto('/city')} class={PRIMARY_BUTTON}>Back to the city</button>
					{:else}
						<button type="button" onclick={() => (passedOut = null)} class={PRIMARY_BUTTON}>Back to the casino</button>
					{/if}
				</div>
			{:else if closed}
				<div class="p-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] text-sm text-[var(--text-primary)] space-y-3">
					<p>
						The tables are closing. Security walks you to the door: {casino.name} is open {hoursLabel(casino)}. You can still play on
						{ONLINE_CASINO_NAME} from your phone.
					</p>
					<a href="/city" class="{PRIMARY_BUTTON} inline-block">Back to the city</a>
				</div>
			{:else}
				<div class="grid grid-cols-5 gap-1 p-1 mb-5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
					{#each TABS as t (t.id)}
						<button
							type="button"
							role="tab"
							aria-selected={tab === t.id}
							disabled={busy || (handInPlay && (t.id === 'slots' || t.id === 'roulette'))}
							class="py-2 rounded-lg text-xs @md:text-sm font-medium transition disabled:opacity-40 {tab === t.id
								? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
								: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
							onclick={() => go(t.id)}
						>
							{t.label}
						</button>
					{/each}
				</div>

				{#if error}
					<div class="mb-5 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
				{/if}

				{#if tab === 'lobby'}
					<LobbyTab {atTables} {session} allTime={game.casinoNet} {stats} {hand} onPlay={go} />
				{:else if tab === 'slots'}
					<SlotsTab money={game.money} bind:bet={bets.slots} {busy} {play} />
				{:else if tab === 'roulette'}
					<RouletteTab money={game.money} bind:bet={bets.roulette} {busy} {play} />
				{:else if tab === 'blackjack'}
					<BlackjackTab money={game.money} bind:bet={bets.blackjack} {busy} {hand} {play} />
				{:else}
					<HistoryTab {rounds} {more} {stats} loading={loadingMore} onMore={loadMore} />
				{/if}
			{/if}
		</div>
	</div>
{/snippet}

{#if embedded}
	<div class="mb-4 flex items-baseline justify-between gap-3 text-sm tabular-nums">
		<span class="text-[var(--text-muted)]">Cash <span class="text-[var(--text-primary)] font-semibold">{formatMoney(game.money)}</span></span>
		<span class="text-[var(--text-muted)]">Session <span class="font-semibold {gainClass(session)}">{signed(session)}</span></span>
	</div>
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader
			title={casino.name}
			subtitle="Open {hoursLabel(casino)} · the house always wins, eventually"
			clock={game}
			money={game.money}
		>
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Tonight</p>
				<p class="text-xl font-semibold tabular-nums {gainClass(session)}">{signed(session)}</p>
			</div>
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
