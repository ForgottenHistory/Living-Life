<script lang="ts">
	import PriceChart from '../PriceChart.svelte';
	import { weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { CARD, HEADING, dayWord, gainClass, signed } from '../markets/shared';
	import { TONE, type ShopView } from './shared';

	/** How the shop's doing: the profit so far, what's held back, and what's up. */
	let { view, onOpen, onProducts }: { view: ShopView; onOpen: (id: string) => void; onProducts: () => void } = $props();

	let shop = $derived(view.shop);
	let up = $derived(view.products.filter((p) => p.listing));
	// What the shop had made by the end of each day shown
	let chart = $derived.by(() => {
		let total = shop.profit - shop.days.reduce((s, d) => s + d.profit, 0);
		return shop.days.map((d) => ({ label: `${weekdayLabel(d.day)}, ${d.orders} ${d.orders === 1 ? 'order' : 'orders'}, ${signed(d.profit)}`, value: (total += d.profit) }));
	});
	const week = (p: (typeof up)[number]) => p.days.reduce((s, d) => s + d.profit, 0);
</script>

<div class="space-y-7">
	<section>
		<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">{shop.name}</p>
		<p class="text-3xl font-semibold tabular-nums {gainClass(shop.profit)}">{signed(shop.profit)}</p>
		<p class="text-sm text-[var(--text-secondary)]">since you opened, everything counted</p>
		{#if chart.length > 1}
			<div class="mt-3"><PriceChart points={chart} format={signed} height={130} baseline={{ value: 0, label: 'Even' }} /></div>
		{/if}
	</section>

	<div class="grid grid-cols-2 @xl:grid-cols-4 gap-3">
		<div class="{CARD} p-4">
			<p class="text-xs text-[var(--text-muted)]">Stars</p>
			<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums mt-1">{shop.rating === null ? 'None yet' : `${shop.rating.toFixed(1)} ★`}</p>
			<p class="text-xs text-[var(--text-muted)]">{shop.reviews} {shop.reviews === 1 ? 'review' : 'reviews'}</p>
		</div>
		<div class="{CARD} p-4">
			<p class="text-xs text-[var(--text-muted)]">Sold</p>
			<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums mt-1">{shop.sold.toLocaleString('en-US')}</p>
		</div>
		<div class="{CARD} p-4">
			<p class="text-xs text-[var(--text-muted)]">Held back</p>
			<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums mt-1">{formatMoney(shop.held)}</p>
			<p class="text-xs text-[var(--text-muted)]">{shop.nextPay ? `${formatMoney(shop.nextPay.amount)} ${dayWord(shop.nextPay.day, view.game.day)}` : 'Nothing coming'}</p>
		</div>
		<div class="{CARD} p-4">
			<p class="text-xs text-[var(--text-muted)]">Ads, a day</p>
			<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums mt-1">{formatMoney(up.reduce((s, p) => s + p.listing!.budget, 0))}</p>
			<p class="text-xs text-[var(--text-muted)]">You have {formatMoney(view.game.money)}</p>
		</div>
	</div>

	<section>
		<h3 class={HEADING}>On your page</h3>
		{#if up.length === 0}
			<div class="{CARD} p-5 text-center">
				<p class="text-sm text-[var(--text-secondary)] mb-4">Your page is empty. It has a visitor. It's you.</p>
				<button class={SECONDARY_BUTTON} onclick={onProducts}>Find something to sell</button>
			</div>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each up as p (p.id)}
					<button class="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => onOpen(p.id)}>
						<span class="text-2xl" aria-hidden="true">{p.emoji}</span>
						<span class="min-w-0 flex-1">
							<span class="block text-sm font-medium text-[var(--text-primary)] truncate">{p.name}</span>
							<span class="block text-xs text-[var(--text-muted)]">
								{formatMoney(p.listing!.price)} ·
								{#if !p.listing!.ad}no ad yet{:else if p.listing!.budget === 0}ad paused{:else}<span class={TONE[p.listing!.ad.wear.tone]}>{p.listing!.ad.wear.label.toLowerCase()}</span>{/if}
							</span>
						</span>
						<span class="text-right">
							<span class="block text-sm tabular-nums {gainClass(week(p))}">{p.days.length > 0 ? signed(Math.round(week(p) * 100) / 100) : 'New'}</span>
							<span class="block text-xs text-[var(--text-muted)]">last 7 days</span>
						</span>
					</button>
				{/each}
			</div>
		{/if}
	</section>
</div>
