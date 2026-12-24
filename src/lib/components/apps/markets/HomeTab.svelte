<script lang="ts">
	import PriceChart from '../PriceChart.svelte';
	import { formatMoney } from '$lib/game/money';
	import { hourLabel, weekdayLabel } from '$lib/game/clock';
	import { getHome } from '$lib/game/homes';
	import { roommateShare } from '$lib/game/homeLife';
	import { getVehicle } from '$lib/game/transport';
	import { LOTTERY_DRAW_HOUR } from '$lib/game/lottery';
	import { STOCKS, getStock, percentLabel, priceLabel, weeklyDividend } from '$lib/game/stocks';
	import { creditReport, minimumPayment, savingsInterest, weekOf, weekStartDay } from '$lib/game/finance';
	import { CARD, HEADING, dayWord, gainClass, signed, stamp, type MarketsData } from './shared';

	/**
	 * The money app's front page: what you're worth and how that's gone, where
	 * it sits, what's coming in and going out, your shares, today's movers
	 * and the statement (the money lines of your feed).
	 */
	let { data, onOpen, onTab }: { data: MarketsData; onOpen: (ticker: string) => void; onTab: (tab: 'bank' | 'credit') => void } = $props();

	let game = $derived(data.game);
	let worth = $derived(data.netWorth);

	// Every day kept, then now
	let chart = $derived([
		...data.history.filter((h) => h.day < game.day).map((h) => ({ label: `Day ${h.day}, ${weekdayLabel(h.day)}`, value: h.total })),
		{ label: 'Now', value: worth.total }
	]);
	let since = $derived(chart.length > 1 ? worth.total - chart[0].value : 0);

	let parts = $derived(
		[
			{ label: 'Cash', value: worth.cash, tab: null },
			{ label: 'Savings', value: worth.savings, tab: 'bank' as const },
			{ label: 'Investments', value: worth.investments, tab: null },
			{ label: 'Property', value: worth.property, tab: null }
		].filter((p) => p.value > 0)
	);
	let assets = $derived(parts.reduce((s, p) => s + p.value, 0));

	let nextMonday = $derived(weekStartDay(weekOf(game.day) + 1));

	// What's coming in and going out, soonest first
	let upcoming = $derived.by(() => {
		const items: { day: number; label: string; amount: number; hour?: number }[] = [];
		const home = getHome(game.homeId);
		if (home) {
			const rent = Math.round((home.weeklyRent - (game.roommateCharacterId ? roommateShare(home.weeklyRent) : 0)) * 100) / 100;
			items.push({ day: game.rentDueDay, label: `Rent, ${home.name}`, amount: -(rent + game.rentOwed) });
		}
		const vehicle = getVehicle(game.vehicleId);
		if (vehicle && vehicle.weeklyCost > 0 && game.vehicleCostDueDay) {
			items.push({ day: game.vehicleCostDueDay, label: `${vehicle.name} running costs`, amount: -vehicle.weeklyCost });
		}
		if (game.loanBalance > 0) {
			const withInterest = game.loanBalance * (1 + creditReport(game).weeklyRate);
			items.push({ day: nextMonday, label: 'Credit line payment (at least)', amount: -minimumPayment(withInterest) });
		}
		if (data.property.owned.length > 0) {
			items.push({ day: data.property.owned[0].nextDay, label: 'Rent from your properties', amount: data.property.nextNet });
		}
		const interest = savingsInterest(game.savings);
		if (interest > 0) items.push({ day: nextMonday, label: 'Savings interest', amount: interest });
		const dividends = data.portfolio.holdings.reduce((sum, h) => {
			const stock = getStock(h.ticker);
			const price = data.quotes.find((q) => q.ticker === h.ticker)?.price ?? 0;
			return sum + (stock ? h.shares * weeklyDividend(stock, price) : 0);
		}, 0);
		if (dividends >= 0.01) items.push({ day: nextMonday, label: 'Dividends (about)', amount: Math.round(dividends * 100) / 100 });
		const draws = [...new Set(data.lottery.pending.map((t) => t.drawDay))];
		for (const d of draws) {
			const n = data.lottery.pending.filter((t) => t.drawDay === d).length;
			items.push({ day: d, hour: LOTTERY_DRAW_HOUR, label: `Lottery draw, ${n} ${n === 1 ? 'ticket' : 'tickets'}`, amount: 0 });
		}
		return items.sort((a, b) => a.day - b.day || (a.hour ?? 0) - (b.hour ?? 0));
	});

	let movers = $derived(
		STOCKS.map((stock) => {
			const q = data.quotes.find((x) => x.ticker === stock.ticker)!;
			return { stock, quote: q, change: q.open > 0 ? q.price / q.open - 1 : 0 };
		})
			.filter((m) => m.change !== 0)
			.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
	);
	let topMovers = $derived(movers.slice(0, 3));

	let credit = $derived(creditReport(game));

	const TONE: Record<string, string> = {
		good: 'text-[var(--success)]',
		bad: 'text-[var(--error)]',
		neutral: 'text-[var(--text-secondary)]'
	};
</script>

<div class="space-y-7">
	<section>
		<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Net worth</p>
		<p class="text-3xl font-semibold tabular-nums {worth.total < 0 ? 'text-[var(--error)]' : 'text-[var(--text-primary)]'}">
			{worth.total < 0 ? '−' : ''}{formatMoney(Math.abs(worth.total))}
		</p>
		{#if chart.length > 1}
			<p class="text-sm tabular-nums {gainClass(since)}">{signed(Math.round(since * 100) / 100)} since day {data.history[0].day}</p>
		{/if}
		<div class="mt-3">
			{#if chart.length > 1}
				<PriceChart points={chart} format={(v) => `${v < 0 ? '−' : ''}${formatMoney(Math.abs(v))}`} height={140} />
			{:else}
				<p class="text-xs text-[var(--text-muted)]">Your net worth is kept once a day; come back tomorrow for a chart.</p>
			{/if}
		</div>
	</section>

	<section>
		<h3 class={HEADING}>Where it is</h3>
		<div class="{CARD} divide-y divide-[var(--border-primary)]">
			{#each parts as p (p.label)}
				<svelte:element
					this={p.tab ? 'button' : 'div'}
					role={p.tab ? undefined : 'group'}
					class="w-full block px-4 py-3 text-left {p.tab ? 'hover:bg-[var(--bg-tertiary)] transition' : ''}"
					onclick={p.tab ? () => onTab(p.tab!) : undefined}
				>
					<div class="flex items-center justify-between text-sm">
						<span class="text-[var(--text-secondary)]">{p.label}</span>
						<span class="text-[var(--text-primary)] tabular-nums">{formatMoney(p.value)}</span>
					</div>
					<div class="mt-2 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
						<div class="h-full rounded-full bg-[var(--text-secondary)]" style="width: {assets > 0 ? (p.value / assets) * 100 : 0}%"></div>
					</div>
				</svelte:element>
			{/each}
			{#if worth.debt > 0}
				<button class="w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[var(--bg-tertiary)] transition" onclick={() => onTab('credit')}>
					<span class="text-[var(--text-secondary)]">Owed</span>
					<span class="text-[var(--error)] tabular-nums">−{formatMoney(worth.debt)}</span>
				</button>
			{/if}
			<button class="w-full flex items-center justify-between px-4 py-3 text-sm hover:bg-[var(--bg-tertiary)] transition" onclick={() => onTab('credit')}>
				<span class="text-[var(--text-secondary)]">Credit score</span>
				<span class="text-[var(--text-primary)] tabular-nums">{credit.score} · {credit.tier.label}</span>
			</button>
		</div>
	</section>

	{#if upcoming.length > 0}
		<section>
			<h3 class={HEADING}>Coming up</h3>
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each upcoming as item, i (i)}
					<div class="flex items-center justify-between gap-3 px-4 py-3">
						<div class="min-w-0">
							<p class="text-sm text-[var(--text-primary)] truncate">{item.label}</p>
							<p class="text-xs text-[var(--text-muted)] capitalize">
								{dayWord(item.day, game.day)}{item.hour !== undefined ? ` at ${hourLabel(item.hour)}` : ''}
							</p>
						</div>
						{#if item.amount !== 0}
							<span class="text-sm tabular-nums flex-shrink-0 {item.amount > 0 ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'}">
								{signed(item.amount)}
							</span>
						{/if}
					</div>
				{/each}
			</div>
		</section>
	{/if}

	<section>
		<h3 class={HEADING}>Your shares</h3>
		{#if data.portfolio.holdings.length === 0}
			<p class="text-sm text-[var(--text-muted)]">None yet. Have a look round the market in Trade.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)] overflow-hidden">
				{#each data.portfolio.holdings as h (h.ticker)}
					{@const q = data.quotes.find((x) => x.ticker === h.ticker)}
					<button class="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => onOpen(h.ticker)}>
						<div class="min-w-0">
							<p class="text-sm font-semibold text-[var(--text-primary)]">{h.ticker}</p>
							<p class="text-xs text-[var(--text-muted)] tabular-nums">{h.shares} × {q ? priceLabel(q.price) : ''}</p>
						</div>
						<div class="text-right">
							<p class="text-sm text-[var(--text-primary)] tabular-nums">{formatMoney(h.value)}</p>
							<p class="text-xs tabular-nums {gainClass(h.gain)}">{signed(h.gain)}</p>
						</div>
					</button>
				{/each}
				<div class="flex items-center justify-between px-4 py-3 text-sm">
					<span class="text-[var(--text-muted)]">Total return</span>
					<span class="tabular-nums {gainClass(data.portfolio.gain)}">
						{signed(data.portfolio.gain)}{data.portfolio.cost > 0 ? ` (${percentLabel(data.portfolio.gain / data.portfolio.cost)})` : ''}
					</span>
				</div>
			</div>
		{/if}
	</section>

	{#if topMovers.length > 0}
		<section>
			<h3 class={HEADING}>Today's movers</h3>
			<div class="grid grid-cols-3 gap-2">
				{#each topMovers as m (m.stock.ticker)}
					<button class="{CARD} p-3 text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => onOpen(m.stock.ticker)}>
						<p class="text-sm font-semibold text-[var(--text-primary)]">{m.stock.ticker}</p>
						<p class="text-xs tabular-nums {gainClass(m.change)}">{percentLabel(m.change)}</p>
					</button>
				{/each}
			</div>
		</section>
	{/if}

	<section>
		<h3 class={HEADING}>Statement</h3>
		{#if data.statement.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nothing yet. Rent, trades, interest, payments and winnings show up here.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each data.statement as line (line.id)}
					<div class="px-4 py-3">
						<p class="text-sm {TONE[line.tone]}">{line.text}</p>
						<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">Day {line.day}, {stamp(line.day, line.hour)}</p>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>
