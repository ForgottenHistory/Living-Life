<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { getLocation, hoursLabel, isOpenAt } from '$lib/game/city';
	import { CASINO_LOCATION_ID, GAME_LABEL, ONLINE_CASINO_NAME, vipStatus, vipTitle, type CasinoGame, type VipLevel } from '$lib/game/casino';
	import LobbyTab from './casino/LobbyTab.svelte';
	import SlotsTab from './casino/SlotsTab.svelte';
	import RouletteTab from './casino/RouletteTab.svelte';
	import BlackjackTab from './casino/BlackjackTab.svelte';
	import HistoryTab from './casino/HistoryTab.svelte';
	import MinesTab from './casino/MinesTab.svelte';
	import RocketTab from './casino/RocketTab.svelte';
	import StatsTab from './casino/StatsTab.svelte';
	import GameIcon from './casino/GameIcon.svelte';
	import VipBadge from './casino/VipBadge.svelte';
	import CoinShower from './casino/CoinShower.svelte';
	import { casinoSound, click, levelUp, toggleMute } from './casino/sounds.svelte';
	import { GAME_NEON, neonGain, signed, type Board, type CasinoData, type Hand, type Rocket, type Round, type Tally } from './casino/shared';

	/**
	 * The casino app: the Gilded Ace's slots, roulette and blackjack, at its
	 * tables (the /casino page, while you're there) or online from the phone,
	 * anywhere and at any hour. Each round moves the clock a few minutes
	 * (you can pass out over it). The lobby's icon tiles open each game, VIP &
	 * stats (levels by what you've bet) and History.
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

	type Screen = 'lobby' | CasinoGame | 'stats' | 'history';
	const SCREEN_TITLE: Record<Exclude<Screen, 'lobby'>, string> = { ...GAME_LABEL, stats: 'VIP & stats', history: 'History' };

	const casino = getLocation(CASINO_LOCATION_ID);

	// The app keeps its own copy from here on: every round returns the life as it is now
	// svelte-ignore state_referenced_locally
	let game = $state(data.game);
	// svelte-ignore state_referenced_locally
	let hand = $state<Hand | null>(data.hand);
	// svelte-ignore state_referenced_locally
	let board = $state<Board | null>(data.board);
	// svelte-ignore state_referenced_locally
	let rocket = $state<Rocket | null>(data.rocket);
	// svelte-ignore state_referenced_locally
	let rounds = $state<Round[]>(data.history.rounds);
	// svelte-ignore state_referenced_locally
	let more = $state(data.history.more);
	// svelte-ignore state_referenced_locally
	let stats = $state<Record<CasinoGame | 'all', Tally>>(data.stats);
	// svelte-ignore state_referenced_locally
	const startMoney = data.game.money;
	// svelte-ignore state_referenced_locally
	let screen = $state<Screen>(
		data.rocket && !data.rocket.outcome ? 'crash' : data.hand && !data.hand.outcome ? 'blackjack' : data.board && !data.board.outcome ? 'mines' : 'lobby'
	);
	let bets = $state<Record<CasinoGame, number>>({ slots: 5, roulette: 10, blackjack: 20, mines: 10, crash: 10 });
	/** A VIP level just reached, shown over everything until dismissed. */
	let promoted = $state<VipLevel | null>(null);
	let busy = $state(false);
	let loadingMore = $state(false);
	let error = $state<string | null>(null);
	let passedOut = $state<number | null>(null);

	let session = $derived(Math.round((game.money - startMoney) * 100) / 100);
	let atTables = $derived(game.locationId === CASINO_LOCATION_ID && isOpenAt(casino, game.hour));
	let handInPlay = $derived(hand !== null && hand.outcome === null);
	let flying = $derived(rocket !== null && rocket.outcome === null);
	// The page is the casino floor: once it closes (and no hand's on the table) you're shown out
	let closed = $derived(!embedded && !atTables && !handInPlay);

	function go(next: Screen) {
		if (next !== screen) click();
		screen = next;
		error = null;
	}

	/** The phone's back button: up a level in here, or false when already at the top. */
	export function goBack(): boolean {
		if (promoted) promoted = null;
		else if (passedOut) passedOut = null;
		else if (screen === 'lobby') return false;
		// As the Lobby button: not while a round is being played
		else if (!busy && !flying) go('lobby');
		return true;
	}

	/** Add a finished round to the history and the totals. */
	function keep(round: Round) {
		// The rocket's cash-out and its watch can both bring the same round back
		if (rounds.some((r) => r.id === round.id)) return;
		const before = vipStatus(stats.all.staked).current;
		rounds = [round, ...rounds];
		const net = Math.round((round.returned - round.stake) * 100) / 100;
		const add = (t: Tally): Tally => ({
			rounds: t.rounds + 1,
			staked: Math.round((t.staked + round.stake) * 100) / 100,
			net: Math.round((t.net + net) * 100) / 100,
			best: Math.max(t.best, net)
		});
		stats = { ...stats, [round.kind]: add(stats[round.kind]), all: add(stats.all) };
		const after = vipStatus(stats.all.staked).current;
		if (after.level > before.level) {
			promoted = after;
			// After the round's own sound
			setTimeout(levelUp, 900);
		}
	}

	/** Take in a result played with `hold`, once the game has shown it. */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	function release(result: any) {
		apply(result);
		busy = false;
	}

	/** Take in what the server said after a round or a move. */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	function apply(result: any) {
		game = result.game;
		if (result.hand !== undefined) hand = result.hand;
		if (result.board !== undefined) board = result.board;
		if (result.rocket !== undefined) rocket = result.rocket;
		if (result.round) keep(result.round);
		if (result.passedOut) passedOut = result.passedOut;
		// The clock and cash moved: the phone and the page behind it catch up
		// (the app keeps its own copy, so their fresh data doesn't reset it)
		if (embedded) invalidateAll();
	}

	/**
	 * Play a round on the server. With `hold`, the result isn't taken in yet
	 * and the app stays busy: the game shows it first (the roulette ball
	 * landing), then hands it to `release`, so the cash doesn't give it away.
	 */
	async function play(path: string, body: object = {}, hold = false) {
		if (busy) return null;
		busy = true;
		error = null;
		let held = false;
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
			if (hold) held = true;
			else apply(result);
			return result;
		} catch {
			error = 'Could not reach the server';
			return null;
		} finally {
			if (!held) busy = false;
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
	<div class="@container relative">
		{#if promoted}
			<!-- A VIP level reached: over the whole app until tapped away -->
			<button
				type="button"
				onclick={() => (promoted = null)}
				class="absolute inset-0 z-20 flex flex-col items-center justify-start pt-24 gap-4 bg-[var(--casino-ink)]/80 backdrop-blur-sm text-center overflow-hidden rounded-2xl"
			>
				<CoinShower count={50} />
				<p class="casino-win text-3xl">Level up!</p>
				<VipBadge level={promoted} class="px-6 py-2.5 text-xl" />
				<p class="text-sm font-bold text-[var(--casino-text)]">Welcome to {vipTitle(promoted)}.</p>
				<span class="casino-btn">Sweet</span>
			</button>
		{/if}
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
				{#if screen !== 'lobby'}
					<div class="flex items-center gap-3 mb-4">
						<button
							type="button"
							onclick={() => go('lobby')}
							disabled={busy || flying}
							class="casino-btn-alt !px-3 !py-1.5 text-xs flex items-center gap-1 disabled:opacity-40"
							title={flying ? 'Cash out or wait for it to land first' : undefined}
						>
							<GameIcon kind="lobby" class="w-4 h-4" /> Lobby
						</button>
						<span class="flex items-center gap-2 min-w-0 {screen in GAME_NEON ? GAME_NEON[screen as CasinoGame] : 'casino-neon-pink'}">
							<GameIcon kind={screen} class="w-6 h-6 flex-shrink-0" />
							<span class="text-lg font-black uppercase tracking-wider truncate">{SCREEN_TITLE[screen]}</span>
						</span>
					</div>
				{/if}

				{#if error}
					<div class="mb-5 p-3 rounded-xl border-2 border-[var(--casino-red)] bg-[var(--casino-red-deep)]/70 text-[var(--casino-text)] font-semibold text-sm" role="alert">{error}</div>
				{/if}

				{#if screen === 'lobby'}
					<LobbyTab {atTables} {session} allTime={game.casinoNet} {stats} {hand} {board} {rocket} onOpen={go} />
				{:else if screen === 'slots'}
					<SlotsTab money={game.money} bind:bet={bets.slots} {busy} {play} />
				{:else if screen === 'roulette'}
					<RouletteTab money={game.money} bind:bet={bets.roulette} {busy} {play} {release} />
				{:else if screen === 'blackjack'}
					<BlackjackTab money={game.money} bind:bet={bets.blackjack} {busy} {hand} {play} />
				{:else if screen === 'mines'}
					<MinesTab money={game.money} bind:bet={bets.mines} {busy} {board} {play} />
				{:else if screen === 'crash'}
					<RocketTab money={game.money} bind:bet={bets.crash} {busy} {rocket} {play} {apply} gameId={game.id} />
				{:else if screen === 'stats'}
					<StatsTab {stats} allTime={game.casinoNet} />
				{:else}
					<HistoryTab {rounds} {more} loading={loadingMore} onMore={loadMore} />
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
