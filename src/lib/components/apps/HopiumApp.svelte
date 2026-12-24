<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import Sparkline from '$lib/components/game/Sparkline.svelte';
	import CoinDetail from './hopium/CoinDetail.svelte';
	import { formatMoney } from '$lib/game/money';
	import { ageLabel, ascended, boardCoins, compactMoney, curveProgress, hopiumMinute, rugged, BOARD_SIZE } from '$lib/game/memecoins';
	import { CARD, HEADING } from './markets/shared';
	import { changeLabel, coinRow, gainClass, rowFor, type CoinRow, type HopiumData } from './hopium/shared';

	/**
	 * Hopium, the meme coin launchpad: a board of coins launching every few
	 * minutes (New, Hot, Ascended), your bags, and a coin's page with its
	 * chart, ticket, trades and replies. The coins are worked out here from
	 * the life (`$lib/game/memecoins.ts`), as Markets works out its prices.
	 * Nothing in it takes time: the charts move as the clock does.
	 */
	let {
		data,
		embedded = false,
		show = null
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: HopiumData;
		/** Inside the phone: no page header. */
		embedded?: boolean;
		/** A coin to open (the home computer, from Undertow); a new object opens it again. */
		show?: { coinId: number } | null;
	} = $props();

	const TABS = [
		{ id: 'new', label: 'New' },
		{ id: 'hot', label: 'Hot' },
		{ id: 'ascended', label: 'Ascended' },
		{ id: 'bags', label: 'Bags' }
	] as const;
	type Tab = (typeof TABS)[number]['id'];

	let tab = $state<Tab>('new');
	let coinId = $state<number | null>(null);

	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let top = $state<HTMLDivElement | null>(null);

	let game = $derived(data.game);
	let now = $derived(hopiumMinute(game.day, game.hour, game.minute));
	let board = $derived(boardCoins(game.id, now, game.cityName).map((coin) => coinRow(game.id, coin, now)));

	let rows = $derived.by((): CoinRow[] => {
		if (tab === 'new') return board.slice(0, BOARD_SIZE);
		if (tab === 'hot') {
			// Still going: not rugged, story not over, sorted by the last hour
			return board
				.filter((r) => !rugged(r.coin, now) && now - r.coin.launch <= r.coin.endAge)
				.sort((a, b) => b.change - a.change)
				.slice(0, BOARD_SIZE);
		}
		if (tab === 'ascended') return board.filter((r) => ascended(r.coin, now)).sort((a, b) => b.mcap - a.mcap);
		return [];
	});

	let bags = $derived(
		data.bags
			.map((bag) => ({ bag, row: rowFor(game.id, bag.coinId, now, game.cityName) }))
			.filter((b): b is { bag: (typeof data.bags)[number]; row: CoinRow } => b.row !== null)
	);
	let holding = $derived(bags.filter((b) => b.bag.tokens > 0).sort((a, b) => b.bag.value - a.bag.value));
	let soldOut = $derived(bags.filter((b) => b.bag.tokens <= 0).sort((a, b) => b.bag.firstBought - a.bag.firstBought));

	function go(next: Tab) {
		tab = next;
		coinId = null;
		error = null;
		notice = null;
		top?.scrollIntoView({ block: 'nearest' });
	}

	function open(id: number) {
		coinId = id;
		error = null;
		notice = null;
		top?.scrollIntoView({ block: 'nearest' });
	}

	$effect(() => {
		if (show) open(show.coinId);
	});

	/** The phone's back button: up a level in here, or false when already at the top. */
	export function goBack(): boolean {
		if (coinId === null) return false;
		coinId = null;
		return true;
	}

	async function run(key: string, url: string, body: object) {
		if (busy) return null;
		busy = key;
		error = null;
		notice = null;
		try {
			const res = await fetch(url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await res.json().catch(() => ({}));
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			await invalidateAll();
			return result as Record<string, unknown>;
		} catch {
			error = 'Could not reach the server';
			return null;
		} finally {
			busy = null;
		}
	}
</script>

{#snippet coinLine(r: CoinRow, right: import('svelte').Snippet | null = null)}
	{@const age = now - r.coin.launch}
	<button
		class="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[var(--bg-tertiary)] transition"
		onclick={() => open(r.coin.id)}
	>
		<span class="w-10 h-10 shrink-0 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] flex items-center justify-center text-xl" aria-hidden="true">
			{r.coin.emoji}
		</span>
		<span class="min-w-0 flex-1">
			<span class="flex items-baseline gap-2 min-w-0">
				<span class="text-sm font-medium text-[var(--text-primary)] truncate">{r.coin.name}</span>
				<span class="text-xs text-[var(--text-muted)] shrink-0">${r.coin.ticker}</span>
			</span>
			<span class="block text-xs text-[var(--text-muted)] tabular-nums truncate">
				{ageLabel(age)} ago
				{#if rugged(r.coin, now)}
					· <span class="text-[var(--error)]">Rugged</span>
				{:else if ascended(r.coin, now)}
					· Ascended 🎓
				{:else}
					· curve {Math.round(curveProgress(r.coin, r.mcap, now) * 100)}%
				{/if}
			</span>
		</span>
		<span class="hidden @sm:block shrink-0"><Sparkline points={r.spark} width={64} height={24} /></span>
		{#if right}
			{@render right()}
		{:else}
			<span class="text-right shrink-0">
				<span class="block text-sm text-[var(--text-primary)] tabular-nums">{compactMoney(r.mcap)}</span>
				<span class="block text-xs tabular-nums {gainClass(r.change)}">{changeLabel(r.change)}</span>
			</span>
		{/if}
	</button>
{/snippet}

{#snippet content()}
	<div class="@container" bind:this={top}>
		<div class="max-w-2xl mx-auto">
			{#if embedded}
				<div class="flex items-end justify-between gap-3 mb-4">
					<p class="text-xs text-[var(--text-muted)]">💊 Meme coins. Mostly scams. Sometimes the moon.</p>
					<p class="text-sm text-[var(--text-secondary)] tabular-nums">{formatMoney(game.money)}</p>
				</div>
			{/if}

			<div class="grid grid-cols-4 gap-1 p-1 mb-6 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
				{#each TABS as t (t.id)}
					<button
						role="tab"
						aria-selected={tab === t.id && coinId === null}
						class="py-2 rounded-lg text-sm font-medium transition {tab === t.id && coinId === null
							? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
							: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
						onclick={() => go(t.id)}
					>
						{t.label}{t.id === 'bags' && holding.length > 0 ? ` (${holding.length})` : ''}
					</button>
				{/each}
			</div>

			{#if notice}
				<div class="mb-6 p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">
					{notice}
				</div>
			{/if}
			{#if error}
				<div class="mb-6 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
			{/if}

			{#if coinId !== null}
				<CoinDetail {coinId} {data} {run} {busy} onNotice={(text) => (notice = text)} onBack={() => (coinId = null)} />
			{:else if tab === 'bags'}
				<div class="space-y-6">
					<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
						<div class="bg-[var(--bg-secondary)] px-4 py-3">
							<p class="text-[0.7rem] text-[var(--text-muted)]">Bags worth now</p>
							<p class="text-sm text-[var(--text-primary)] tabular-nums">{formatMoney(data.value)}</p>
						</div>
						<div class="bg-[var(--bg-secondary)] px-4 py-3">
							<p class="text-[0.7rem] text-[var(--text-muted)]">All-time on Hopium</p>
							<p class="text-sm tabular-nums {gainClass(data.gain)}">{data.gain >= 0 ? '+' : '−'}{formatMoney(Math.abs(data.gain))}</p>
						</div>
					</div>

					<section>
						<h3 class={HEADING}>Holding</h3>
						{#if holding.length === 0}
							<p class="text-sm text-[var(--text-muted)]">No bags. Pick something stupid off the board and ape in.</p>
						{:else}
							<div class="{CARD} divide-y divide-[var(--border-primary)] overflow-hidden">
								{#each holding as { bag, row } (bag.coinId)}
									{#snippet worth()}
										<span class="text-right shrink-0">
											<span class="block text-sm text-[var(--text-primary)] tabular-nums">{formatMoney(bag.value)}</span>
											<span class="block text-xs tabular-nums {gainClass(bag.gain)}">
												{bag.gain >= 0 ? '+' : '−'}{formatMoney(Math.abs(bag.gain))}
											</span>
										</span>
									{/snippet}
									{@render coinLine(row, worth)}
								{/each}
							</div>
						{/if}
					</section>

					{#if soldOut.length > 0}
						<section>
							<h3 class={HEADING}>Sold out</h3>
							<div class="{CARD} divide-y divide-[var(--border-primary)] overflow-hidden">
								{#each soldOut as { bag, row } (bag.coinId)}
									{#snippet result()}
										<span class="text-right shrink-0">
											<span class="block text-xs text-[var(--text-muted)] tabular-nums">{formatMoney(bag.invested)} in</span>
											<span class="block text-sm tabular-nums {gainClass(bag.gain)}">
												{bag.gain >= 0 ? '+' : '−'}{formatMoney(Math.abs(bag.gain))}
											</span>
										</span>
									{/snippet}
									{@render coinLine(row, result)}
								{/each}
							</div>
						</section>
					{/if}
				</div>
			{:else}
				<p class="text-xs text-[var(--text-muted)] mb-3">
					{#if tab === 'new'}
						Fresh off the launchpad. Most of these are rugs.
					{:else if tab === 'hot'}
						Biggest movers in the last hour that haven't rugged yet.
					{:else}
						Coins that filled the bonding curve. Survivors, for now.
					{/if}
					Prices move as the clock does.
				</p>
				{#if rows.length === 0}
					<p class="text-sm text-[var(--text-muted)]">Nothing here right now.</p>
				{:else}
					<div class="{CARD} divide-y divide-[var(--border-primary)] overflow-hidden">
						{#each rows as r (r.coin.id)}
							{@render coinLine(r)}
						{/each}
					</div>
				{/if}
			{/if}
		</div>
	</div>
{/snippet}

{#if embedded}
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title="💊 Hopium" subtitle="Meme coins. Mostly scams. Sometimes the moon. · nothing here takes time" clock={data.game} money={data.game.money}>
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Bags</p>
				<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">{formatMoney(data.value)}</p>
			</div>
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
