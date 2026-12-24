<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { CARD, HEADING, gainClass, signed } from '../markets/shared';
	import { TONE, costLabel, type ProductView, type ShopView } from './shared';

	/** Everything your suppliers have: what's up first, then the rest. */
	let { view, onOpen }: { view: ShopView; onOpen: (id: string) => void } = $props();

	let groups = $derived(
		[
			{ label: 'On your page', items: view.products.filter((p) => p.listing) },
			{ label: 'Could be', items: view.products.filter((p) => !p.listing) }
		].filter((g) => g.items.length > 0)
	);
	const isVeil = (id: string) => view.suppliers.find((s) => s.id === id)?.veil ?? false;
	/** The least it costs from anyone. */
	function from(p: ProductView): string {
		const offer = p.offers.reduce((a, b) => (b.cost < a.cost ? b : a));
		return costLabel(offer.cost, isVeil(offer.supplierId));
	}
</script>

<div class="space-y-7">
	{#each groups as group (group.label)}
		<section>
			<h3 class={HEADING}>{group.label}</h3>
			<div class="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-3 gap-3">
				{#each group.items as p (p.id)}
					<button class="{CARD} p-4 text-left hover:border-[var(--border-secondary)] transition flex gap-4" onclick={() => onOpen(p.id)}>
						<span class="text-3xl" aria-hidden="true">{p.emoji}</span>
						<span class="min-w-0 flex-1">
							<span class="block font-medium text-[var(--text-primary)]">{p.name}</span>
							<span class="block text-xs {TONE[p.trend.tone]} mt-0.5">{p.trend.label}</span>
							<span class="block text-xs text-[var(--text-muted)] mt-2 tabular-nums">Costs from {from(p)} · sells around {formatMoney(p.worth)}</span>
							{#if p.total}
								<span class="block text-xs mt-1 tabular-nums {gainClass(p.total.profit)}">{p.total.orders} sold, {signed(p.total.profit)} so far</span>
							{/if}
						</span>
					</button>
				{/each}
			</div>
		</section>
	{/each}

	<section>
		<h3 class={HEADING}>Your suppliers</h3>
		<div class="{CARD} divide-y divide-[var(--border-primary)]">
			{#each view.suppliers as s (s.id)}
				<div class="px-4 py-3">
					<div class="flex items-baseline justify-between gap-3">
						<p class="text-sm font-medium text-[var(--text-primary)]">{s.name}</p>
						<p class="text-xs text-[var(--text-muted)] whitespace-nowrap">{s.days} days in the post{s.veil ? ' · paid in VEIL' : ''}</p>
					</div>
					<p class="text-xs text-[var(--text-muted)]">{s.from}</p>
					<p class="text-sm text-[var(--text-secondary)] mt-1">{s.pitch}</p>
					{#if s.problem}<p class="text-xs text-[var(--warning)] mt-1">{s.problem}</p>{/if}
				</div>
			{/each}
		</div>
		{#if view.wallet !== null}
			<p class="text-xs text-[var(--text-muted)] mt-3">You have {costLabel(Math.floor(view.wallet), true)}.</p>
		{/if}
	</section>
</div>
