<script lang="ts">
	import PriceChart from '../PriceChart.svelte';
	import CandleChart from '../CandleChart.svelte';
	import { chartStyle, setChartStyle } from '../chartStyle.svelte';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import { toCandles, bucketFor } from '$lib/game/candles';
	import { publicCalls } from '$lib/game/coinCalls';
	import {
		HOPIUM_FEE_RATE,
		LIQUIDITY_SHARE,
		ageLabel,
		ascended,
		buyQuote,
		coinAt,
		compactMoney,
		compactTokens,
		curveProgress,
		fromHopiumMinute,
		hopiumMinute,
		mcapAt,
		recentReplies,
		recentTrades,
		rugged,
		sellQuote
	} from '$lib/game/memecoins';
	import { CARD, HEADING, INPUT, chipClass } from '../markets/shared';
	import { changeLabel, gainClass, type HopiumData, type RunAction } from './shared';

	/**
	 * One coin: its chart (line or candles, by market cap), the bonding curve,
	 * a ticket (buy in dollars, sell a share of your bag, with the price
	 * impact shown first), your bag, the trades going through and the
	 * replies under it. Worked out here from the life, as the server does.
	 */
	let {
		coinId,
		data,
		run,
		busy,
		onBack,
		onNotice
	}: {
		coinId: number;
		data: HopiumData;
		run: RunAction;
		busy: string | null;
		onBack: () => void;
		onNotice: (text: string) => void;
	} = $props();

	let game = $derived(data.game);
	let now = $derived(hopiumMinute(game.day, game.hour, game.minute));
	let coin = $derived(coinAt(game.id, coinId, game.cityName)!);
	let mcap = $derived(mcapAt(game.id, coin, now) ?? coin.startMcap);
	let age = $derived(now - coin.launch);
	let bag = $derived(data.bags.find((b) => b.coinId === coinId && b.tokens > 0) ?? null);
	let isRugged = $derived(rugged(coin, now));
	let isAscended = $derived(ascended(coin, now));
	let progress = $derived(curveProgress(coin, mcap, now));

	const RANGES = [
		{ id: '30m', minutes: 30 },
		{ id: '2h', minutes: 120 },
		{ id: '12h', minutes: 720 },
		{ id: 'All', minutes: Infinity }
	] as const;
	/** Points sampled across a range: enough for candles with wicks. */
	const SAMPLES = 240;
	let range = $state<(typeof RANGES)[number]['id']>('2h');

	function stamp(t: number): string {
		const at = fromHopiumMinute(t);
		const when = at.day < 1 ? `${1 - at.day}d before you arrived` : weekdayLabel(at.day).slice(0, 3);
		return `${when} ${timeLabel(at.hour, at.minute)}`;
	}

	let points = $derived.by(() => {
		const span = RANGES.find((r) => r.id === range)!.minutes;
		const from = Math.max(coin.launch, now - Math.min(span, age));
		const steps = Math.min(SAMPLES, Math.max(1, now - from));
		const out: { label: string; value: number }[] = [];
		for (let i = 0; i <= steps; i++) {
			const t = Math.round(from + ((now - from) * i) / steps);
			out.push({ label: t === now ? 'Now' : stamp(t), value: mcapAt(game.id, coin, t) ?? coin.startMcap });
		}
		return out;
	});
	let candles = $derived(toCandles(points, bucketFor(points.length)));
	let rangeChange = $derived(points.length > 1 ? points[points.length - 1].value / points[0].value - 1 : 0);

	// The all-time high, sampled from launch
	let ath = $derived.by(() => {
		let best = coin.startMcap;
		const step = Math.max(1, Math.floor(age / 400));
		for (let t = coin.launch; t <= now; t += step) best = Math.max(best, mcapAt(game.id, coin, t) ?? 0);
		return Math.max(best, mcap);
	});

	/** A made-up but steady holder count: more people pile in as it grows. */
	let holders = $derived(Math.round(12 + Math.sqrt(ath) * 0.9 + (coinId % 17)));

	let trades = $derived(recentTrades(game.id, coin, now, 10));
	// The callers on Undertow say it here too, once everybody may know
	let replies = $derived(
		[...publicCalls(game.id, coin, now, game.cityName), ...recentReplies(game.id, coin, now, 10)].sort((a, b) => b.t - a.t).slice(0, 10)
	);

	// The ticket
	let side = $state<'buy' | 'sell'>('buy');
	let amount = $state<number | null>(100);
	let percent = $state(100);
	let dollars = $derived(amount !== null && Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0);
	let buy = $derived(dollars > 0 ? buyQuote(mcap, dollars) : null);
	let sell = $derived(bag ? sellQuote(mcap, bag.tokens * (percent / 100)) : null);

	const BUY_CHIPS = [10, 100, 1000, 10000];

	let problem = $derived.by(() => {
		if (side === 'buy') {
			if (dollars <= 0) return 'Enter an amount';
			if (dollars > game.money) return `You have ${formatMoney(game.money)}`;
		} else if (!bag) return 'You have nothing to sell';
		return null;
	});

	async function submit() {
		const key = `hopium:${coinId}`;
		if (side === 'buy') {
			const result = await run(key, `/api/games/${game.id}/hopium/buy`, { coinId, amount: dollars });
			if (result) {
				onNotice(
					`Bought ${compactTokens(result.tokens as number)} $${coin.ticker} for ${formatMoney(dollars)} (price impact ${changeLabel(result.impact as number)}).`
				);
			}
		} else {
			const result = await run(key, `/api/games/${game.id}/hopium/sell`, { coinId, percent });
			if (result) {
				const gain = result.gain as number;
				onNotice(
					result.soldOut
						? `Sold out of $${coin.ticker} for ${formatMoney(result.dollars as number)}: ${gain >= 0 ? '+' : '−'}${formatMoney(Math.abs(gain))} all in.`
						: `Sold ${percent}% of your $${coin.ticker} for ${formatMoney(result.dollars as number)}.`
				);
				if (result.soldOut) side = 'buy';
			}
		}
	}
</script>

<div class="space-y-6">
	<button onclick={onBack} class="flex items-center gap-1 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition">
		<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
		</svg>
		Back to the board
	</button>

	<div class="flex items-start gap-4">
		<span class="w-16 h-16 shrink-0 rounded-2xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] flex items-center justify-center text-4xl" aria-hidden="true">
			{coin.emoji}
		</span>
		<div class="min-w-0">
			<p class="text-xs uppercase tracking-wider text-[var(--text-muted)]">${coin.ticker} · by {coin.dev} · {ageLabel(age)} ago</p>
			<h2 class="text-lg font-semibold text-[var(--text-primary)]">{coin.name}</h2>
			<p class="text-sm text-[var(--text-secondary)]">{coin.blurb}</p>
		</div>
	</div>

	<div>
		<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Market cap</p>
		<p class="text-3xl font-semibold text-[var(--text-primary)] tabular-nums">{compactMoney(mcap)}</p>
		<p class="text-sm tabular-nums {gainClass(rangeChange)}">{changeLabel(rangeChange)} <span class="text-[var(--text-muted)]">in {RANGES.find((r) => r.id === range)!.minutes >= age ? 'its life' : range}</span></p>
	</div>

	{#if isRugged}
		<div class="p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="status">
			Rugged. The dev sold their whole bag and walked off with the pool.
		</div>
	{/if}

	<section>
		{#if chartStyle.value === 'candles'}
			<CandleChart {candles} format={compactMoney} />
		{:else}
			<PriceChart {points} format={compactMoney} />
		{/if}
		<div class="flex items-center justify-between gap-2 mt-3 flex-wrap">
			<div class="flex gap-2">
				{#each RANGES as r (r.id)}
					<button class={chipClass(range === r.id)} aria-pressed={range === r.id} onclick={() => (range = r.id)}>{r.id}</button>
				{/each}
			</div>
			<button
				class={chipClass(chartStyle.value === 'candles')}
				aria-pressed={chartStyle.value === 'candles'}
				onclick={() => setChartStyle(chartStyle.value === 'candles' ? 'line' : 'candles')}
			>
				Candles
			</button>
		</div>
	</section>

	<section>
		<div class="flex items-baseline justify-between text-xs mb-1.5">
			<span class="text-[var(--text-muted)]">Bonding curve</span>
			<span class="text-[var(--text-secondary)] tabular-nums">{isAscended ? 'Ascended 🎓' : `${Math.round(progress * 100)}%`}</span>
		</div>
		<div class="h-2 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
			<div class="h-full rounded-full bg-[var(--accent-primary)]" style="width: {Math.round(progress * 100)}%"></div>
		</div>
		{#if !isAscended}
			<p class="text-xs text-[var(--text-muted)] mt-1.5">Fills at $100K market cap, when the coin ascends off the curve.</p>
		{/if}
	</section>

	<!-- The ticket -->
	<section class="{CARD} p-4 space-y-3">
		<div class="grid grid-cols-2 gap-2">
			<button class={chipClass(side === 'buy')} aria-pressed={side === 'buy'} onclick={() => (side = 'buy')}>Buy</button>
			<button class={chipClass(side === 'sell')} aria-pressed={side === 'sell'} onclick={() => (side = 'sell')} disabled={!bag}>Sell</button>
		</div>
		{#if side === 'buy'}
			<label class="block">
				<span class="text-xs text-[var(--text-muted)]">Dollars to put in</span>
				<input type="number" min="0" step="1" bind:value={amount} class={INPUT} />
			</label>
			<div class="flex gap-2 flex-wrap">
				{#each BUY_CHIPS as chip (chip)}
					<button class={chipClass(dollars === chip)} onclick={() => (amount = chip)}>{compactMoney(chip)}</button>
				{/each}
				<button class={chipClass(dollars === game.money)} onclick={() => (amount = game.money)}>Max</button>
			</div>
			{#if buy}
				<p class="text-sm text-[var(--text-secondary)] tabular-nums">
					You get {compactTokens(buy.tokens)} ${coin.ticker} ·
					<span class={buy.impact > 0.1 ? 'text-[var(--warning)]' : ''}>price impact {changeLabel(buy.impact)}</span>
				</p>
			{/if}
		{:else if bag}
			<div class="flex gap-2 flex-wrap">
				{#each [10, 25, 50, 100] as p (p)}
					<button class={chipClass(percent === p)} aria-pressed={percent === p} onclick={() => (percent = p)}>{p}%</button>
				{/each}
			</div>
			{#if sell}
				<p class="text-sm text-[var(--text-secondary)] tabular-nums">
					{compactTokens(bag.tokens * (percent / 100))} ${coin.ticker} for {formatMoney(Math.round(sell.dollars * 100) / 100)} ·
					<span class={sell.impact < -0.1 ? 'text-[var(--warning)]' : ''}>price impact {changeLabel(sell.impact)}</span>
				</p>
			{/if}
		{/if}
		<p class="text-xs text-[var(--text-muted)]">
			{Math.round(HOPIUM_FEE_RATE * 100)}% fee each way. The pool is thin: a big order next to it fills at a much worse price.
		</p>
		<button class="{PRIMARY_BUTTON} w-full" disabled={busy !== null || problem !== null} onclick={submit}>
			{busy === `hopium:${coinId}` ? 'Sending…' : side === 'buy' ? `Ape in ${dollars > 0 ? formatMoney(dollars) : ''}` : `Sell ${percent}%`}
		</button>
		{#if problem && !(side === 'buy' && dollars <= 0)}
			<p class="text-xs text-[var(--text-muted)] text-center">{problem}</p>
		{/if}
	</section>

	{#if bag}
		<section>
			<h3 class={HEADING}>Your bag</h3>
			<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
				{#each [
					['Tokens', `${compactTokens(bag.tokens)} · ${((bag.tokens / 1e9) * 100).toFixed(2)}% of supply`],
					['Worth if you sold it all', formatMoney(bag.value)],
					['Put in', formatMoney(bag.invested)],
					['Taken out', formatMoney(bag.returned)]
				] as [label, text] (label)}
					<div class="bg-[var(--bg-secondary)] px-4 py-3">
						<p class="text-[0.7rem] text-[var(--text-muted)]">{label}</p>
						<p class="text-sm text-[var(--text-primary)] tabular-nums">{text}</p>
					</div>
				{/each}
				<div class="bg-[var(--bg-secondary)] px-4 py-3 col-span-2">
					<p class="text-[0.7rem] text-[var(--text-muted)]">Return</p>
					<p class="text-sm tabular-nums {gainClass(bag.gain)}">
						{bag.gain >= 0 ? '+' : '−'}{formatMoney(Math.abs(bag.gain))}
						{#if bag.invested > 0}({changeLabel(bag.gain / bag.invested)}){/if}
					</p>
				</div>
			</div>
		</section>
	{/if}

	<section>
		<h3 class={HEADING}>Stats</h3>
		<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
			{#each [
				['All-time high', compactMoney(ath)],
				['Liquidity', compactMoney(mcap * LIQUIDITY_SHARE)],
				['Holders', holders.toLocaleString('en-US')],
				['Dev holds', isRugged ? 'Nothing. Sold it all.' : `${(coin.devShare * 100).toFixed(1)}%`]
			] as [label, text] (label)}
				<div class="bg-[var(--bg-secondary)] px-4 py-3">
					<p class="text-[0.7rem] text-[var(--text-muted)]">{label}</p>
					<p class="text-sm text-[var(--text-primary)] tabular-nums">{text}</p>
				</div>
			{/each}
		</div>
	</section>

	<section>
		<h3 class={HEADING}>Trades</h3>
		{#if trades.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nobody's trading it.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each trades as trade (trade.t + trade.who)}
					<div class="flex items-center justify-between gap-3 px-4 py-2 text-sm">
						<span class="min-w-0 truncate text-[var(--text-secondary)]">
							{trade.who}{trade.dev ? ' (dev)' : ''}
							<span class={trade.side === 'buy' ? 'text-[var(--success)]' : 'text-[var(--error)]'}>{trade.side === 'buy' ? 'bought' : 'sold'}</span>
							{formatMoney(Math.round(trade.dollars * 100) / 100)}
						</span>
						<span class="text-xs text-[var(--text-muted)] tabular-nums shrink-0">{ageLabel(now - trade.t)} ago</span>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	<section>
		<h3 class={HEADING}>Replies</h3>
		{#if replies.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Crickets.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each replies as reply (reply.t + reply.who)}
					<div class="px-4 py-2.5">
						<p class="text-xs text-[var(--text-muted)] tabular-nums">{reply.who} · {ageLabel(now - reply.t)} ago</p>
						<p class="text-sm text-[var(--text-primary)]">{reply.text}</p>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>
