<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { getLocation, hoursLabel, isOpenAt } from '$lib/game/city';
	import { CASINO_LOCATION_ID, ONLINE_CASINO_NAME, type CasinoGame } from '$lib/game/casino';
	import LobbyTab from './casino/LobbyTab.svelte';
	import SlotsTab from './casino/SlotsTab.svelte';
	import RouletteTab from './casino/RouletteTab.svelte';
	import BlackjackTab from './casino/BlackjackTab.svelte';
	import HistoryTab from './casino/HistoryTab.svelte';
	import { casinoSound, click, toggleMute } from './casino/sounds.svelte';
	import { neonGain, signed, type CasinoData, type Hand, type Round, type Tally } from './casino/shared';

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
		if (next !== tab) click();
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

{#snippet sign()}
	<!-- The lit sign over the door -->
	<div class="relative casino-panel px-4 pt-3 pb-2 mb-4 text-center overflow-hidden">
		<button
			type="button"
			onclick={toggleMute}
			aria-pressed={casinoSound.muted}
			aria-label={casinoSound.muted ? 'Turn sound on' : 'Mute'}
			title={casinoSound.muted ? 'Turn sound on' : 'Mute'}
			class="absolute top-2 right-2 z-10 w-8 h-8 rounded-full flex items-center justify-center bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] text-[var(--casino-gold-light)] hover:text-[var(--casino-pink)] shadow-[0_0_4px_color-mix(in_srgb,var(--casino-gold-deep)_45%,transparent)]"
		>
			<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" />
				{#if casinoSound.muted}
					<path d="m23 9-6 6M17 9l6 6" />
				{:else}
					<path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
				{/if}
			</svg>
		</button>
		<div class="casino-bulbs rounded-full"></div>
		<p class="casino-marquee text-3xl @md:text-4xl my-2">♠ {embedded && !atTables ? 'Gilded Ace' : casino.name} ♠</p>
		{#if embedded && !atTables}
			<p class="-mt-1 mb-1 text-[0.65rem] font-black uppercase tracking-[0.4em] casino-neon-pink">· Online ·</p>
		{/if}
		<div class="casino-bulbs rounded-full"></div>
		<div class="casino-ticker mt-2 text-xs font-bold uppercase tracking-widest text-[var(--casino-gold-light)]" aria-hidden="true">
			<span>★ Hot slots ★ Blackjack pays 3 to 2 ★ Red or black? ★ Every spin could be the one ★ Lucky 7s pay big ★ The night is young ★</span>
		</div>
		<div class="grid grid-cols-2 gap-2 mt-3">
			<div class="rounded-lg bg-[var(--casino-ink)] border border-[var(--casino-gold-deep)] py-1.5">
				<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-text-dim)]">Cash</p>
				<p class="font-mono text-lg font-black tabular-nums casino-neon-gold">{formatMoney(game.money)}</p>
			</div>
			<div class="rounded-lg bg-[var(--casino-ink)] border border-[var(--casino-gold-deep)] py-1.5">
				<p class="text-[0.6rem] font-black uppercase tracking-widest text-[var(--casino-text-dim)]">{embedded ? 'Session' : 'Tonight'}</p>
				<p class="font-mono text-lg font-black tabular-nums {neonGain(session)}">{signed(session)}</p>
			</div>
		</div>
	</div>
{/snippet}

{#snippet content()}
	<div class="@container">
		<div class="max-w-3xl mx-auto">
			{@render sign()}
			{#if passedOut}
				<div class="casino-panel p-5 text-sm space-y-3" role="alert">
					<p>
						{atTables || !embedded ? 'You passed out at the table.' : 'You passed out over your phone.'} You woke up {durationLabel(passedOut)} later.
					</p>
					{#if !embedded}
						<button type="button" onclick={() => goto('/city')} class="casino-btn">Back to the city</button>
					{:else}
						<button type="button" onclick={() => (passedOut = null)} class="casino-btn">Back to the casino</button>
					{/if}
				</div>
			{:else if closed}
				<div class="casino-panel p-5 text-sm space-y-3">
					<p>
						The tables are closing. Security walks you to the door: {casino.name} is open {hoursLabel(casino)}. You can still play on
						{ONLINE_CASINO_NAME} from your phone.
					</p>
					<a href="/city" class="casino-btn inline-block">Back to the city</a>
				</div>
			{:else}
				<div class="grid grid-cols-5 gap-1 p-1 mb-5 rounded-full bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] shadow-[0_0_7px_color-mix(in_srgb,var(--casino-gold-deep)_45%,transparent)]" role="tablist">
					{#each TABS as t (t.id)}
						<button
							type="button"
							role="tab"
							aria-selected={tab === t.id}
							disabled={busy || (handInPlay && (t.id === 'slots' || t.id === 'roulette'))}
							class="py-2 px-0.5 rounded-full text-[0.6rem] @md:text-xs font-black uppercase tracking-tight truncate transition disabled:opacity-40 {tab === t.id
								? 'bg-gradient-to-b from-[var(--casino-gold-light)] via-[var(--casino-gold)] to-[var(--casino-gold-deep)] text-[var(--casino-ink)] shadow-[0_0_6px_color-mix(in_srgb,var(--casino-gold)_45%,transparent)]'
								: 'text-[var(--casino-gold-light)] hover:text-[var(--casino-pink)]'}"
							onclick={() => go(t.id)}
						>
							{t.label}
						</button>
					{/each}
				</div>

				{#if error}
					<div class="mb-5 p-3 rounded-xl border-2 border-[var(--casino-red)] bg-[var(--casino-red-deep)]/70 text-[var(--casino-text)] font-semibold text-sm" role="alert">{error}</div>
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
	<!-- Fills the phone's screen edge to edge, over its padding -->
	<div class="casino -mx-4 -my-5 px-3 py-4 min-h-[calc(100%+2.5rem)]">
		{@render content()}
	</div>
{:else}
	<div class="casino h-full flex flex-col">
		<MoneyHeader title={casino.name} subtitle="Open {hoursLabel(casino)} · the house always wins, eventually" clock={game} money={game.money} />
		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
