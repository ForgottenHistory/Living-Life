<script lang="ts">
	import type { MiddlemanView } from '$lib/server/services/dropshipService';
	import { durationLabel } from '$lib/game/clock';
	import { PAYOUT_DAYS, SHOP_APP_NAME, SHOP_FEE, SHOP_NAME_MAX, SHOP_OPEN_COST, SHOP_OPEN_MINUTES } from '$lib/game/dropship';
	import { formatMoney } from '$lib/game/money';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { getCityActions } from '$lib/components/game/cityContext';
	import OverviewTab from './middleman/OverviewTab.svelte';
	import ProductDetail from './middleman/ProductDetail.svelte';
	import ProductsTab from './middleman/ProductsTab.svelte';
	import CustomersTab from './middleman/CustomersTab.svelte';
	import { CARD, INPUT, dayWord } from './markets/shared';
	import type { ShopAction, ShopTimedAction, ShopView } from './middleman/shared';

	/**
	 * Middleman, your drop shipping shop: how it's going, the products (a
	 * product opens its numbers, supplier, price and ad) and the customers.
	 * On the computer (`desk`) you also make things: the shop, pages, ads.
	 */
	let { data, desk = false }: { data: MiddlemanView; desk?: boolean } = $props();

	const city = getCityActions();

	const TABS = [
		{ id: 'overview', label: 'Overview' },
		{ id: 'products', label: 'Products' },
		{ id: 'customers', label: 'Customers' }
	] as const;
	let tab = $state<(typeof TABS)[number]['id']>('overview');
	let productId = $state<string | null>(null);
	let name = $state('');
	let outcome = $state<string | null>(null);
	let top = $state<HTMLDivElement | null>(null);

	let view = $derived(data.shop ? (data as ShopView) : null);
	let product = $derived(view?.products.find((p) => p.id === productId) ?? null);

	function go(next: typeof tab) {
		tab = next;
		productId = null;
		outcome = null;
	}
	function open(id: string) {
		tab = 'products';
		productId = id;
		outcome = null;
	}

	/** The phone's back button: up a level in here, or false when already at the top. */
	export function goBack(): boolean {
		if (!productId) return false;
		productId = null;
		outcome = null;
		return true;
	}

	const url = (path: string) => `/api/games/${data.game.id}/computer/shop/${path}`;
	const act: ShopAction = async (key, path, body) => {
		outcome = null;
		const result = await city.act(`shop:${key}`, url(path), body);
		if (result) outcome = result.outcome;
		return result;
	};
	const make: ShopTimedAction = async (key, label, path, body) => {
		outcome = null;
		const result = await city.passTime(`shop:${key}`, label, 'At your computer', url(path), { body });
		if (result) outcome = [result.outcome, city.passedOutNotice(result)].filter(Boolean).join(' ');
		top?.scrollIntoView({ block: 'start' });
		return result;
	};
</script>

<div class="@container select-text" bind:this={top}>
	{#if !view}
		<div class="max-w-lg mx-auto py-6 space-y-5">
			<div>
				<h2 class="text-2xl font-semibold text-[var(--text-primary)]">{SHOP_APP_NAME}</h2>
				<p class="text-sm text-[var(--text-secondary)] mt-2">
					Sell things you have never seen to people you will never meet. They order from you, a supplier posts it, and you keep the difference.
				</p>
			</div>
			<ul class="{CARD} divide-y divide-[var(--border-primary)] text-sm text-[var(--text-secondary)]">
				<li class="px-4 py-3">Most products don't sell. You find out which by trying them.</li>
				<li class="px-4 py-3">You pay for goods and ads at once. {SHOP_APP_NAME} holds what you sell for {PAYOUT_DAYS} days, and keeps {SHOP_FEE * 100}%.</li>
				<li class="px-4 py-3">Most shops lose money. Bring more than the {formatMoney(SHOP_OPEN_COST)} it costs to open.</li>
			</ul>
			{#if desk}
				<form
					class="space-y-3"
					onsubmit={(e) => {
						e.preventDefault();
						make('open', 'Drawing a logo…', 'open', { name });
					}}
				>
					<label class="block">
						<span class="text-xs text-[var(--text-muted)]">What's it called?</span>
						<input bind:value={name} maxlength={SHOP_NAME_MAX} placeholder="Good Things Ltd" class="{INPUT} mt-1.5" />
					</label>
					<button type="submit" class={PRIMARY_BUTTON} disabled={!name.trim() || data.game.money < SHOP_OPEN_COST || city.busy() !== null}>
						Open the shop · {formatMoney(SHOP_OPEN_COST)} · {durationLabel(SHOP_OPEN_MINUTES)}
					</button>
					{#if data.game.money < SHOP_OPEN_COST}<p class="text-xs text-[var(--text-muted)]">You have {formatMoney(data.game.money)}.</p>{/if}
				</form>
			{:else}
				<p class="text-sm text-[var(--text-muted)]">You open a shop on your home computer. After that you can keep an eye on it from here.</p>
			{/if}
		</div>
	{:else}
		<div class="grid grid-cols-3 gap-1 p-1 mb-6 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
			{#each TABS as t (t.id)}
				<button
					role="tab"
					aria-selected={tab === t.id}
					class="py-2 rounded-lg text-sm font-medium transition {tab === t.id
						? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
						: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
					onclick={() => go(t.id)}
				>
					{t.label}{#if t.id === 'customers' && view.tickets.length > 0}<span class="ml-1.5 text-xs">{view.tickets.length}</span>{/if}
				</button>
			{/each}
		</div>

		{#if view.shop.frozen}
			<div class="mb-6 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">
				{view.shop.frozen.why === 'seized' ? 'Customs are looking at your parcels.' : `${SHOP_APP_NAME} took your page down for its stars.`}
				Nothing sells until {dayWord(view.shop.frozen.until, data.game.day)}. Ads are paused.
			</div>
		{/if}
		{#if outcome}
			<div class="mb-6 p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">{outcome}</div>
		{/if}

		{#if tab === 'overview'}
			<OverviewTab {view} onOpen={open} onProducts={() => go('products')} />
		{:else if tab === 'products'}
			{#if product}
				{#key product.id}
					<ProductDetail {view} {product} {desk} {act} {make} busy={city.busy()} onBack={() => goBack()} />
				{/key}
			{:else}
				<ProductsTab {view} onOpen={open} />
			{/if}
		{:else}
			<CustomersTab {view} {act} busy={city.busy()} />
		{/if}
	{/if}
</div>
