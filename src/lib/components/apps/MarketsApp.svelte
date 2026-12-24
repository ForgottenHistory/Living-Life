<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import HomeTab from './markets/HomeTab.svelte';
	import TradeTab from './markets/TradeTab.svelte';
	import StockDetail from './markets/StockDetail.svelte';
	import BankTab from './markets/BankTab.svelte';
	import CreditTab from './markets/CreditTab.svelte';
	import { formatMoney } from '$lib/game/money';
	import { priceLabel, getStock } from '$lib/game/stocks';
	import type { MarketsData } from './markets/shared';

	/**
	 * The money app: Home (net worth, where it is, what's coming, your shares,
	 * the statement), Trade (every ticker, orders; a ticker opens its chart,
	 * news and ticket), Bank (savings) and Credit (score and credit line).
	 * Nothing in it takes time.
	 */
	let {
		data,
		embedded = false,
		wide = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: MarketsData;
		/** Inside the phone: no page header. */
		embedded?: boolean;
		/**
		 * On the home computer's big screen: the tabs become a sidebar with your
		 * net worth and cash over them, and the tab gets the rest of the width.
		 */
		wide?: boolean;
	} = $props();

	const TABS = [
		{ id: 'home', label: 'Home' },
		{ id: 'trade', label: 'Trade' },
		{ id: 'bank', label: 'Bank' },
		{ id: 'credit', label: 'Credit' }
	] as const;
	type Tab = (typeof TABS)[number]['id'];

	let tab = $state<Tab>('home');
	let ticker = $state<string | null>(null);
	let stock = $derived(ticker ? getStock(ticker) : null);

	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let top = $state<HTMLDivElement | null>(null);

	function go(next: Tab) {
		tab = next;
		ticker = null;
		error = null;
		notice = null;
		top?.scrollIntoView({ block: 'nearest' });
	}

	function open(next: string) {
		tab = 'trade';
		ticker = next;
		error = null;
		notice = null;
		top?.scrollIntoView({ block: 'nearest' });
	}

	/** The phone's back button: up a level in here, or false when already at the top. */
	export function goBack(): boolean {
		if (!ticker) return false;
		ticker = null;
		return true;
	}

	/** What the server did, in words. */
	function describe(url: string, body: Record<string, unknown>, result: Record<string, unknown>): string {
		const what = url.split('/').slice(-2).join('/');
		const n = body.shares as number;
		const money = (v: unknown) => formatMoney(v as number);
		switch (what) {
			case 'market/buy':
				return `Bought ${n} ${body.ticker} at ${priceLabel(result.price as number)}: ${money(result.total)} with the fee.`;
			case 'market/sell': {
				const gain = result.gain as number;
				return `Sold ${n} ${body.ticker} at ${priceLabel(result.price as number)}: ${money(result.proceeds)} after the fee (${gain >= 0 ? '+' : '−'}${formatMoney(Math.abs(gain))}).`;
			}
			case 'market/order':
				return `Order placed: it fills when ${body.ticker} reaches ${priceLabel(body.price as number)}.`;
			case 'market/cancel-order':
				return 'Order cancelled.';
			case 'bank/deposit':
				return `Saved ${money(body.amount)}.`;
			case 'bank/withdraw':
				return `Took ${money(body.amount)} out of savings.`;
			case 'credit/borrow':
				return `Borrowed ${money(body.amount)}. It's in your cash.`;
			case 'credit/repay':
				return `Paid ${money(body.amount)} off your credit line.`;
			default:
				return 'Done.';
		}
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
			notice = describe(url, body as Record<string, unknown>, result);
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

{#snippet figures()}
	<div>
		<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Net worth</p>
		<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
			{data.netWorth.total < 0 ? '−' : ''}{formatMoney(Math.abs(data.netWorth.total))}
		</p>
	</div>
{/snippet}

{#snippet tabs()}
	{#each TABS as t (t.id)}
		<button
			role="tab"
			aria-selected={tab === t.id}
			class="py-2 rounded-lg text-sm font-medium transition {wide ? 'px-3 text-left' : ''} {tab === t.id
				? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
				: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
			onclick={() => go(t.id)}
		>
			{t.label}
		</button>
	{/each}
{/snippet}

{#snippet content()}
	<div class="@container {wide ? 'flex gap-8 items-start' : ''}" bind:this={top}>
		{#if wide}
			<nav class="w-52 flex-shrink-0 sticky top-0 space-y-5">
				{@render figures()}
				<div>
					<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Cash</p>
					<p class="text-base font-semibold text-[var(--text-primary)] tabular-nums">{formatMoney(data.game.money)}</p>
				</div>
				<div class="flex flex-col gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
					{@render tabs()}
				</div>
			</nav>
		{/if}
		<div class={wide ? 'flex-1 min-w-0 max-w-4xl' : 'max-w-2xl mx-auto'}>
			{#if !wide}
				<div class="grid grid-cols-4 gap-1 p-1 mb-6 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
					{@render tabs()}
				</div>
			{/if}

			{#if notice}
				<div class="mb-6 p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">
					{notice}
				</div>
			{/if}
			{#if error}
				<div class="mb-6 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
			{/if}

			{#if tab === 'home'}
				<HomeTab {data} onOpen={open} onTab={go} />
			{:else if tab === 'trade'}
				{#if stock}
					<StockDetail {stock} {data} {run} {busy} onBack={() => (ticker = null)} />
				{:else}
					<TradeTab {data} {run} {busy} onOpen={open} />
				{/if}
			{:else if tab === 'bank'}
				<BankTab {data} {run} {busy} />
			{:else}
				<CreditTab {data} {run} {busy} />
			{/if}
		</div>
	</div>
{/snippet}

{#if embedded}
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title="Markets" subtitle="Trading, savings and credit · nothing here takes time" clock={data.game} money={data.game.money}>
			{@render figures()}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
