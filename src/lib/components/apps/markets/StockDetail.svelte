<script lang="ts">
	import PriceChart from '../PriceChart.svelte';
	import CandleChart from '../CandleChart.svelte';
	import { chartStyle, setChartStyle } from '../chartStyle.svelte';
	import { bucketFor, toCandles } from '$lib/game/candles';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import { HOURS_PER_DAY, hourLabel } from '$lib/game/clock';
	import {
		MARKET_CLOSE,
		MARKET_OPEN,
		fromHourIndex,
		hourIndex,
		marketOpen,
		nextOpen,
		percentLabel,
		priceHistory,
		priceLabel,
		riskLabel,
		roundPrice,
		tradeFee,
		weeklyDividend,
		type Stock
	} from '$lib/game/stocks';
	import { rateLabel } from '$lib/game/finance';
	import { CARD, HEADING, INPUT, LINK_BUTTON, chipClass, dayWord, gainClass, signed, stamp, type MarketsData, type RunAction } from './shared';

	/**
	 * One stock: its chart over a range you pick, the day's figures, your
	 * position, a trade ticket (at the market price now, or a limit or stop
	 * order that waits for its price) and its news. The history is worked out
	 * here from the life's seed, as the server does (`priceHistory`).
	 */
	let {
		stock,
		data,
		run,
		busy,
		onBack
	}: { stock: Stock; data: MarketsData; run: RunAction; busy: string | null; onBack: () => void } = $props();

	let game = $derived(data.game);
	let quote = $derived(data.quotes.find((q) => q.ticker === stock.ticker)!);
	let held = $derived(data.portfolio.holdings.find((h) => h.ticker === stock.ticker) ?? null);
	let change = $derived(quote.open > 0 ? quote.price / quote.open - 1 : 0);

	const RANGES = [
		{ id: '1D', hours: HOURS_PER_DAY },
		{ id: '1W', hours: HOURS_PER_DAY * 7 },
		{ id: '1M', hours: HOURS_PER_DAY * 28 },
		{ id: 'All', hours: Infinity }
	] as const;
	/** Shown when a range would hold too few trading hours (a weekend's 1D). */
	const MIN_CHART_POINTS = 8;
	let range = $state<(typeof RANGES)[number]['id']>('1W');

	let now = $derived(hourIndex(game.day, game.hour));
	let history = $derived(priceHistory(game.id, stock, now));

	// Trading hours only (a closed market doesn't move), then now
	let moving = $derived.by(() => {
		const list: number[] = [];
		for (let i = 0; i < now; i++) {
			const t = fromHourIndex(i);
			if (marketOpen(stock, t.day, t.hour)) list.push(i);
		}
		list.push(now);
		return list;
	});

	let chart = $derived.by(() => {
		const span = RANGES.find((r) => r.id === range)!.hours;
		let indices = moving.filter((i) => now - i <= span);
		if (indices.length < MIN_CHART_POINTS) indices = moving.slice(-MIN_CHART_POINTS);
		return indices.map((i) => {
			const t = fromHourIndex(i);
			return { label: i === now ? 'Now' : stamp(t.day, t.hour), value: roundPrice(history.prices[i]) };
		});
	});

	// The same range as candles (a few trading hours each on the longer ranges)
	let candles = $derived(toCandles(chart, bucketFor(chart.length)));

	let chartChange = $derived(chart.length > 1 ? chart[chart.length - 1].value / chart[0].value - 1 : 0);

	// The day's figures: the moving hours since midnight
	let today = $derived.by(() => {
		const start = hourIndex(game.day, 0);
		const prices = moving
			.filter((i) => i >= start && (i < now || quote.isOpen))
			.map((i) => roundPrice(history.prices[i]));
		return prices.length ? { high: Math.max(...prices), low: Math.min(...prices) } : null;
	});
	let rangeHigh = $derived(Math.max(...chart.map((p) => p.value)));
	let rangeLow = $derived(Math.min(...chart.map((p) => p.value)));

	let news = $derived([...history.jumps].reverse());

	// The ticket
	let side = $state<'buy' | 'sell'>('buy');
	let kind = $state<'market' | 'limit' | 'stop'>('market');
	let shares = $state(1);
	let trigger = $state<number | null>(null);
	let count = $derived(Number.isFinite(shares) && shares > 0 ? Math.floor(shares) : 0);
	let atPrice = $derived(kind === 'market' ? quote.price : (trigger ?? 0));
	let value = $derived(Math.round(count * atPrice * 100) / 100);
	let fee = $derived(tradeFee(value));

	function maxBuy(price: number): number {
		if (price <= 0) return 0;
		let n = Math.floor(game.money / price);
		while (n > 0 && n * price + tradeFee(n * price) > game.money) n--;
		return n;
	}

	let ticketProblem = $derived.by(() => {
		if (count === 0) return 'Enter a number of shares';
		if (kind === 'market' && !quote.isOpen) return 'The market is closed: place a limit or stop order instead';
		if (kind !== 'market' && !(atPrice > 0)) return 'Name a price';
		if (side === 'sell' && (!held || held.shares < count)) return `You have ${held?.shares ?? 0} to sell`;
		if (side === 'buy' && kind === 'market' && value + fee > game.money) return `That's ${formatMoney(value + fee)} with the fee`;
		return null;
	});

	/** What the order will do, in words. */
	let ticketLine = $derived.by(() => {
		if (kind === 'market') return `${side === 'buy' ? 'Buy' : 'Sell'} ${count} at ${priceLabel(quote.price)} now`;
		const when =
			kind === 'limit' ? (side === 'buy' ? 'at or under' : 'at or over') : side === 'sell' ? 'if it falls to' : 'if it rises to';
		return `${side === 'buy' ? 'Buy' : 'Sell'} ${count} ${when} ${atPrice > 0 ? priceLabel(atPrice) : '…'}, whenever that is`;
	});

	function pickKind(next: typeof kind) {
		kind = next;
		// A sensible starting price: a little under for buying, over for selling, stops the other way
		if (next !== 'market') {
			const below = (next === 'limit') === (side === 'buy');
			trigger = roundPrice(quote.price * (below ? 0.95 : 1.05));
		}
	}

	async function submit() {
		const key = `trade:${stock.ticker}`;
		if (kind === 'market') {
			await run(key, `/api/games/${game.id}/market/${side}`, { ticker: stock.ticker, shares: count });
		} else {
			await run(key, `/api/games/${game.id}/market/order`, { ticker: stock.ticker, side, kind, shares: count, price: atPrice });
		}
	}

	let opens = $derived(nextOpen(stock, game.day, game.hour));
	let portfolioShare = $derived(held && data.portfolio.value > 0 ? held.value / data.portfolio.value : 0);
	let myOrders = $derived(data.orders.open.filter((o) => o.ticker === stock.ticker));
</script>

<div class="space-y-6">
	<button onclick={onBack} class="flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition">
		<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		All stocks
	</button>

	<div>
		<p class="text-xs uppercase tracking-wider text-[var(--text-muted)]">{stock.ticker} · {stock.sector}</p>
		<h2 class="text-lg font-semibold text-[var(--text-primary)]">{stock.name}</h2>
		<p class="text-3xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">{priceLabel(quote.price)}</p>
		<p class="text-sm tabular-nums {gainClass(change)}">
			{quote.price >= quote.open ? '+' : '−'}${Math.abs(quote.price - quote.open).toFixed(quote.price < 1 ? 4 : 2)} ({percentLabel(change)}) today
		</p>
		<p class="text-xs text-[var(--text-muted)] mt-1">
			{#if quote.isOpen}
				<span class="text-[var(--success)]">●</span> Market open
			{:else}
				Market closed · opens {dayWord(opens.day, game.day)} at {hourLabel(opens.hour)}
			{/if}
		</p>
	</div>

	<section>
		{#if chartStyle.value === 'candles'}
			<CandleChart {candles} format={priceLabel} baseline={held ? { value: held.avgCost, label: 'You paid' } : null} />
		{:else}
			<PriceChart
				points={chart}
				format={priceLabel}
				baseline={held ? { value: held.avgCost, label: 'You paid' } : null}
			/>
		{/if}
		<div class="flex items-center justify-between gap-2 mt-3 flex-wrap">
			<div class="flex gap-2">
				{#each RANGES as r (r.id)}
					<button class={chipClass(range === r.id)} aria-pressed={range === r.id} onclick={() => (range = r.id)}>{r.id}</button>
				{/each}
			</div>
			<span class="flex items-center gap-3">
				<span class="text-xs tabular-nums {gainClass(chartChange)}">{percentLabel(chartChange)}</span>
				<button
					class={chipClass(chartStyle.value === 'candles')}
					aria-pressed={chartStyle.value === 'candles'}
					onclick={() => setChartStyle(chartStyle.value === 'candles' ? 'line' : 'candles')}
				>
					Candles
				</button>
			</span>
		</div>
	</section>

	<!-- The ticket -->
	<section class="{CARD} p-4 space-y-3">
		<div class="grid grid-cols-2 gap-2">
			<button class={chipClass(side === 'buy')} aria-pressed={side === 'buy'} onclick={() => { side = 'buy'; pickKind(kind); }}>Buy</button>
			<button class={chipClass(side === 'sell')} aria-pressed={side === 'sell'} onclick={() => { side = 'sell'; pickKind(kind); }} disabled={!held}>Sell</button>
		</div>
		<div class="flex gap-2 flex-wrap">
			<button class={chipClass(kind === 'market')} aria-pressed={kind === 'market'} onclick={() => pickKind('market')}>Market</button>
			<button class={chipClass(kind === 'limit')} aria-pressed={kind === 'limit'} onclick={() => pickKind('limit')}>Limit</button>
			<button class={chipClass(kind === 'stop')} aria-pressed={kind === 'stop'} onclick={() => pickKind('stop')}>
				{side === 'sell' ? 'Stop-loss' : 'Stop'}
			</button>
		</div>
		<div class="grid gap-2 {kind === 'market' ? 'grid-cols-1' : 'grid-cols-2'}">
			<label class="block">
				<span class="text-xs text-[var(--text-muted)]">Shares</span>
				<input type="number" min="1" step="1" bind:value={shares} class={INPUT} />
			</label>
			{#if kind !== 'market'}
				<label class="block">
					<span class="text-xs text-[var(--text-muted)]">{kind === 'limit' ? 'Limit price' : 'Stop price'}</span>
					<input type="number" min="0" step="0.01" bind:value={trigger} class={INPUT} />
				</label>
			{/if}
		</div>
		<div class="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] tabular-nums">
			<span>{count > 0 && atPrice > 0 ? `${formatMoney(value)} + ${formatMoney(fee)} fee` : ''}</span>
			<span class="flex gap-3">
				{#if side === 'buy'}
					<button class={LINK_BUTTON} onclick={() => (shares = maxBuy(atPrice))}>Max {maxBuy(atPrice)}</button>
				{:else if held}
					<button class={LINK_BUTTON} onclick={() => (shares = held.shares)}>All {held.shares}</button>
				{/if}
			</span>
		</div>
		<p class="text-sm text-[var(--text-secondary)]">{ticketLine}</p>
		{#if kind !== 'market'}
			<p class="text-xs text-[var(--text-muted)]">
				Waits until the price gets there, even while you're busy or asleep. Nothing is set aside: if you can't cover it then, it's
				cancelled.
			</p>
		{/if}
		<button class="{PRIMARY_BUTTON} w-full" disabled={busy !== null || ticketProblem !== null} onclick={submit}>
			{busy === `trade:${stock.ticker}`
				? 'Sending…'
				: kind === 'market'
					? side === 'buy'
						? 'Buy now'
						: 'Sell now'
					: 'Place order'}
		</button>
		{#if ticketProblem && count > 0}
			<p class="text-xs text-[var(--text-muted)] text-center">{ticketProblem}</p>
		{/if}
	</section>

	{#if myOrders.length > 0}
		<section>
			<h3 class={HEADING}>Your orders</h3>
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each myOrders as o (o.id)}
					<div class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
						<span class="text-[var(--text-secondary)] tabular-nums">
							{o.side === 'buy' ? 'Buy' : 'Sell'} {o.shares} · {o.kind === 'limit' ? 'limit' : 'stop'} {priceLabel(o.price)}
						</span>
						<button
							class="text-xs text-[var(--text-muted)] {LINK_BUTTON}"
							disabled={busy !== null}
							onclick={() => run(`cancel:${o.id}`, `/api/games/${game.id}/market/cancel-order`, { orderId: o.id })}
						>
							Cancel
						</button>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	{#if held}
		<section>
			<h3 class={HEADING}>Your position</h3>
			<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
				{#each [
					['Shares', `${held.shares}`],
					['Value', formatMoney(held.value)],
					['Paid on average', priceLabel(held.avgCost)],
					['Return', `${signed(held.gain)}`],
					['Of your portfolio', `${Math.round(portfolioShare * 100)}%`],
					['Dividend a week', stock.dividendYield > 0 ? formatMoney(Math.round(held.shares * weeklyDividend(stock, quote.price) * 100) / 100) : 'None']
				] as [label, text] (label)}
					<div class="bg-[var(--bg-secondary)] px-4 py-3">
						<p class="text-[0.7rem] text-[var(--text-muted)]">{label}</p>
						<p class="text-sm tabular-nums {label === 'Return' ? gainClass(held.gain) : 'text-[var(--text-primary)]'}">{text}</p>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section>
		<h3 class={HEADING}>Stats</h3>
		<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
			{#each [
				['Open', priceLabel(quote.open)],
				["Today's range", today ? `${priceLabel(today.low)} – ${priceLabel(today.high)}` : 'No trading yet'],
				[`${range} high`, priceLabel(rangeHigh)],
				[`${range} low`, priceLabel(rangeLow)],
				['Dividend yield', stock.dividendYield > 0 ? `${rateLabel(stock.dividendYield)} a year` : 'None'],
				['Risk', riskLabel(stock)],
				['Trades', stock.allHours ? 'Around the clock' : `Weekdays ${hourLabel(MARKET_OPEN)}–${hourLabel(MARKET_CLOSE)}`],
				['Fee', `${formatMoney(tradeFee(0))} + 0.1%`]
			] as [label, text] (label)}
				<div class="bg-[var(--bg-secondary)] px-4 py-3">
					<p class="text-[0.7rem] text-[var(--text-muted)]">{label}</p>
					<p class="text-sm text-[var(--text-primary)] tabular-nums">{text}</p>
				</div>
			{/each}
		</div>
		<p class="text-sm text-[var(--text-secondary)] mt-3">{stock.blurb}</p>
	</section>

	<section>
		<h3 class={HEADING}>News</h3>
		{#if news.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nothing in the papers about {stock.name} lately.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each news as jump (jump.hour)}
					{@const t = fromHourIndex(jump.hour)}
					<div class="px-4 py-3">
						<p class="text-sm text-[var(--text-primary)]">{jump.headline}</p>
						<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
							{t.day < 1 ? 'Before you arrived' : `Day ${t.day}, ${stamp(t.day, t.hour)}`} ·
							<span class={gainClass(jump.change)}>{percentLabel(jump.change)}</span>
						</p>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>
