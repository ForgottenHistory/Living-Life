<script lang="ts">
	import type { PageData } from '../../../routes/markets/$types';
	import { invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import Sparkline from '$lib/components/game/Sparkline.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import { hourLabel, weekdayLabel } from '$lib/game/clock';
	import {
		MARKET_CLOSE,
		MARKET_OPEN,
		SPARK_POINTS,
		STOCKS,
		TRADE_FEE,
		TRADE_FEE_RATE,
		nextOpen,
		percentLabel,
		priceLabel,
		tradeFee
	} from '$lib/game/stocks';

	/**
	 * The stock market: every ticker with its price, today's change, a
	 * sparkline, what you hold and buy/sell. Trading takes no time, only while
	 * the market's open, with a fee per trade.
	 */
	let {
		data,
		embedded = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: Omit<PageData, 'user'>;
		/** Inside the phone: no page header, just the figure and the content. */
		embedded?: boolean;
	} = $props();

	let game = $derived(data.game);
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	// Quantity typed per ticker
	let qty = $state<Record<string, number>>({});

	let rows = $derived(
		STOCKS.map((stock) => {
			const quote = data.quotes.find((q) => q.ticker === stock.ticker)!;
			const held = data.portfolio.holdings.find((h) => h.ticker === stock.ticker) ?? null;
			return { stock, quote, held, change: quote.open > 0 ? quote.price / quote.open - 1 : 0 };
		})
	);

	function gainClass(n: number): string {
		return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
	}

	function signed(n: number): string {
		return `${n >= 0 ? '+' : '−'}${formatMoney(Math.abs(n))}`;
	}

	function amount(ticker: string): number {
		const n = Math.floor(qty[ticker] ?? 1);
		return Number.isFinite(n) && n > 0 ? n : 0;
	}

	/** Most whole shares your cash covers, fee included. */
	function maxBuy(price: number): number {
		let n = Math.floor(game.money / price);
		while (n > 0 && n * price + tradeFee(n * price) > game.money) n--;
		return n;
	}

	async function trade(side: 'buy' | 'sell', ticker: string, shares: number) {
		busy = `${side}:${ticker}`;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/games/${game.id}/market/${side}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ ticker, shares })
			});
			const result = await res.json();
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return;
			}
			notice =
				side === 'buy'
					? `Bought ${shares} ${ticker} at ${priceLabel(result.price)}: ${formatMoney(result.total)} with the fee.`
					: `Sold ${shares} ${ticker} at ${priceLabel(result.price)}: ${formatMoney(result.proceeds)} after the fee (${signed(result.gain)}).`;
			await invalidateAll();
		} catch {
			error = 'Could not reach the server';
		} finally {
			busy = null;
		}
	}

	function opensLabel(ticker: string): string {
		const stock = STOCKS.find((s) => s.ticker === ticker)!;
		const at = nextOpen(stock, game.day, game.hour);
		return `Opens ${at.day === game.day ? 'today' : at.day === game.day + 1 ? 'tomorrow' : weekdayLabel(at.day)} at ${hourLabel(at.hour)}`;
	}
</script>

{#snippet figure()}
			<div>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Portfolio</p>
				<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
					{formatMoney(data.portfolio.value)}
					{#if data.portfolio.holdings.length > 0}
						<span class="text-sm font-normal {gainClass(data.portfolio.gain)}">{signed(data.portfolio.gain)}</span>
					{/if}
				</p>
			</div>
{/snippet}

{#snippet content()}
	<div class="@container">
			<div class="max-w-6xl mx-auto">
				{#if notice}
					<div class="mb-6 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm">
						{notice}
					</div>
				{/if}
				{#if error}
					<div class="mb-6 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm">{error}</div>
				{/if}

				<div class="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
					{#each rows as { stock, quote, held, change } (stock.ticker)}
						{@const n = amount(stock.ticker)}
						{@const value = n * quote.price}
						<div
							class="p-5 rounded-xl border bg-[var(--bg-secondary)] flex flex-col gap-3 {held
								? 'border-[var(--accent-primary)]'
								: 'border-[var(--border-primary)]'}"
						>
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<p class="font-semibold text-[var(--text-primary)]">
										{stock.ticker}
										<span class="ml-1 text-xs font-normal uppercase tracking-wider text-[var(--text-muted)]">{stock.sector}</span>
									</p>
									<p class="text-sm text-[var(--text-secondary)] truncate">{stock.name}</p>
								</div>
								<div class="text-right flex-shrink-0">
									<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">{priceLabel(quote.price)}</p>
									<p class="text-xs tabular-nums {gainClass(change)}">{percentLabel(change)} today</p>
								</div>
							</div>

							<div class="flex items-end justify-between gap-3">
								<Sparkline points={quote.spark} width={200} height={44} />
								<p class="text-[0.65rem] text-[var(--text-muted)] text-right leading-tight">
									last {SPARK_POINTS}<br />trading hours
								</p>
							</div>

							<p class="text-xs text-[var(--text-muted)]">{stock.blurb}</p>

							{#if held}
								<div class="flex items-center justify-between text-xs tabular-nums border-t border-[var(--border-primary)] pt-3">
									<span class="text-[var(--text-secondary)]">{held.shares} shares · paid {priceLabel(held.avgCost)}</span>
									<span>
										<span class="text-[var(--text-primary)]">{formatMoney(held.value)}</span>
										<span class="ml-2 {gainClass(held.gain)}">{signed(held.gain)}</span>
									</span>
								</div>
							{/if}

							<div class="mt-auto pt-1">
								{#if quote.isOpen}
									<div class="flex items-center gap-2 flex-wrap">
										<input
											type="number"
											min="1"
											step="1"
											value={qty[stock.ticker] ?? 1}
											oninput={(e) => (qty[stock.ticker] = Number((e.currentTarget as HTMLInputElement).value))}
											aria-label="Shares of {stock.ticker}"
											class="w-24 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm tabular-nums"
										/>
										<button
											onclick={() => trade('buy', stock.ticker, n)}
											disabled={busy !== null || n === 0 || value + tradeFee(value) > game.money}
											class={PRIMARY_BUTTON}
										>
											{busy === `buy:${stock.ticker}` ? 'Buying…' : 'Buy'}
										</button>
										<button
											onclick={() => trade('sell', stock.ticker, n)}
											disabled={busy !== null || n === 0 || !held || held.shares < n}
											class={SECONDARY_BUTTON}
										>
											{busy === `sell:${stock.ticker}` ? 'Selling…' : 'Sell'}
										</button>
									</div>
									<div class="flex items-center justify-between gap-2 mt-2 text-xs text-[var(--text-muted)] tabular-nums">
										<span>{n > 0 ? `${formatMoney(Math.round(value * 100) / 100)} + ${formatMoney(tradeFee(value))} fee` : ''}</span>
										<span class="flex gap-2">
											<button class="hover:text-[var(--text-primary)] underline-offset-2 hover:underline" onclick={() => (qty[stock.ticker] = maxBuy(quote.price))}>
												Max {maxBuy(quote.price)}
											</button>
											{#if held}
												<button class="hover:text-[var(--text-primary)] underline-offset-2 hover:underline" onclick={() => (qty[stock.ticker] = held.shares)}>
													All {held.shares}
												</button>
											{/if}
										</span>
									</div>
								{:else}
									<p class="text-xs text-[var(--text-muted)]">Market closed · {opensLabel(stock.ticker)}</p>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</div>
	</div>
{/snippet}

{#if embedded}
	<div class="mb-5 text-center">{@render figure()}</div>
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader
			title="Markets"
			subtitle="Weekdays {hourLabel(MARKET_OPEN)}–{hourLabel(MARKET_CLOSE)}, crypto around the clock · {formatMoney(TRADE_FEE)} + {(
				TRADE_FEE_RATE * 100
			).toFixed(1)}% a trade"
			clock={game}
			money={game.money}
		>
			{@render figure()}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
