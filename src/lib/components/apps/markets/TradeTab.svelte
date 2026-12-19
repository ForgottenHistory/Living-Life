<script lang="ts">
	import Sparkline from '$lib/components/game/Sparkline.svelte';
	import { formatMoney } from '$lib/game/money';
	import { hourLabel } from '$lib/game/clock';
	import { MARKET_CLOSE, MARKET_OPEN, STOCKS, fromHourIndex, nextOpen, percentLabel, priceLabel } from '$lib/game/stocks';
	import { CARD, HEADING, LINK_BUTTON, dayWord, gainClass, stamp, type MarketsData, type RunAction } from './shared';

	/**
	 * Every ticker as a row (price, today's change, the recent trend), then
	 * your orders waiting on a price and the ones that closed lately. A row
	 * opens the stock.
	 */
	let {
		data,
		run,
		busy,
		onOpen
	}: { data: MarketsData; run: RunAction; busy: string | null; onOpen: (ticker: string) => void } = $props();

	let game = $derived(data.game);

	let sectors = $derived([...new Set(STOCKS.map((s) => s.sector))]);
	let sector = $state<string | null>(null);

	let rows = $derived(
		STOCKS.filter((s) => sector === null || s.sector === sector).map((stock) => {
			const quote = data.quotes.find((q) => q.ticker === stock.ticker)!;
			const held = data.portfolio.holdings.find((h) => h.ticker === stock.ticker) ?? null;
			return { stock, quote, held, change: quote.open > 0 ? quote.price / quote.open - 1 : 0 };
		})
	);

	// Ordinary stocks share their hours; any one tells when they open
	let exchange = $derived(STOCKS.find((s) => !s.allHours)!);
	let exchangeOpen = $derived(data.quotes.find((q) => q.ticker === exchange.ticker)!.isOpen);
	let opens = $derived(nextOpen(exchange, game.day, game.hour));

	function orderLine(o: MarketsData['orders']['open'][number]): string {
		const how = o.kind === 'limit' ? (o.side === 'buy' ? 'at or under' : 'at or over') : o.side === 'sell' ? 'stop-loss at' : 'stop at';
		return `${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.shares} ${o.ticker} ${how} ${priceLabel(o.price)}`;
	}
</script>

<div class="space-y-6">
	<p class="text-xs text-[var(--text-muted)]">
		{#if exchangeOpen}
			<span class="text-[var(--success)]">●</span> The exchange is open until {hourLabel(MARKET_CLOSE)}. Crypto trades around the clock.
		{:else}
			The exchange is closed: it opens {dayWord(opens.day, game.day)} at {hourLabel(opens.hour)} (weekdays
			{hourLabel(MARKET_OPEN)}–{hourLabel(MARKET_CLOSE)}). Crypto trades around the clock, and orders can be placed any time.
		{/if}
	</p>

	{#if data.orders.open.length > 0}
		<section>
			<h3 class={HEADING}>Open orders</h3>
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each data.orders.open as o (o.id)}
					{@const t = fromHourIndex(o.placedAt)}
					<div class="flex items-center justify-between gap-3 px-4 py-3">
						<button class="min-w-0 text-left" onclick={() => onOpen(o.ticker)}>
							<p class="text-sm text-[var(--text-primary)] tabular-nums">{orderLine(o)}</p>
							<p class="text-xs text-[var(--text-muted)] mt-0.5">Placed {stamp(t.day, t.hour)}</p>
						</button>
						<button
							class="text-xs text-[var(--text-muted)] flex-shrink-0 {LINK_BUTTON}"
							disabled={busy !== null}
							onclick={() => run(`cancel:${o.id}`, `/api/games/${game.id}/market/cancel-order`, { orderId: o.id })}
						>
							{busy === `cancel:${o.id}` ? 'Cancelling…' : 'Cancel'}
						</button>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section>
		<div class="flex gap-2 flex-wrap mb-3">
			<button
				class="px-3 py-1 rounded-full text-xs font-medium border transition {sector === null
					? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
					: 'border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
				aria-pressed={sector === null}
				onclick={() => (sector = null)}>All</button
			>
			{#each sectors as s (s)}
				<button
					class="px-3 py-1 rounded-full text-xs font-medium border transition {sector === s
						? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
						: 'border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
					aria-pressed={sector === s}
					onclick={() => (sector = s)}>{s}</button
				>
			{/each}
		</div>
		<div class="{CARD} divide-y divide-[var(--border-primary)] overflow-hidden">
			{#each rows as { stock, quote, held, change } (stock.ticker)}
				<button class="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => onOpen(stock.ticker)}>
					<div class="min-w-0 flex-1">
						<p class="text-sm font-semibold text-[var(--text-primary)]">{stock.ticker}</p>
						<p class="text-xs text-[var(--text-muted)] truncate">
							{#if held}<span class="text-[var(--text-secondary)]">{held.shares} held ·</span>{/if}
							{stock.name}
						</p>
					</div>
					<div class="hidden @xs:block flex-shrink-0 w-20">
						<Sparkline points={quote.spark} width={80} height={28} />
					</div>
					<div class="text-right flex-shrink-0 w-24">
						<p class="text-sm font-semibold text-[var(--text-primary)] tabular-nums">{priceLabel(quote.price)}</p>
						<p class="text-xs tabular-nums {gainClass(change)}">{percentLabel(change)}</p>
					</div>
				</button>
			{/each}
		</div>
	</section>

	{#if data.orders.closed.length > 0}
		<section>
			<h3 class={HEADING}>Recent orders</h3>
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each data.orders.closed as o (o.id)}
					{@const t = fromHourIndex(o.closedAt ?? o.placedAt)}
					<div class="px-4 py-3">
						<p class="text-sm text-[var(--text-secondary)] tabular-nums">{orderLine(o)}</p>
						<p class="text-xs mt-0.5 {o.status === 'filled' ? 'text-[var(--text-muted)]' : 'text-[var(--error)]'}">
							{o.status === 'filled'
								? `Filled at ${priceLabel(o.fillPrice ?? o.price)} · ${formatMoney(Math.round((o.fillPrice ?? o.price) * o.shares * 100) / 100)} · ${stamp(t.day, t.hour)}`
								: `Cancelled · ${o.note ?? ''}`}
						</p>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<p class="text-xs text-[var(--text-muted)]">
		{STOCKS.filter((s) => s.dividendYield > 0)
			.map((s) => s.ticker)
			.join(', ')} pay dividends to whoever holds them each Monday.
	</p>
</div>
