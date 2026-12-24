<script lang="ts">
	import { untrack } from 'svelte';
	import { durationLabel, weekdayLabel } from '$lib/game/clock';
	import {
		AD_BUDGETS,
		AD_MINUTES,
		ANGLES,
		AUDIENCES,
		LISTING_MINUTES,
		SAMPLE_DAYS,
		SAMPLE_POSTAGE,
		SHOP_FEE,
		getAngle,
		getAudience,
		type AngleId,
		type AudienceId
	} from '$lib/game/dropship';
	import { formatMoney } from '$lib/game/money';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { CARD, HEADING, INPUT, LINK_BUTTON, chipClass, dayWord, gainClass, signed } from '../markets/shared';
	import { TONE, costLabel, type ProductView, type ShopAction, type ShopTimedAction, type ShopView } from './shared';

	/**
	 * One product: its last week in numbers, who supplies it at what price, and
	 * its ad. Visitors say whether the ad works; how many of them buy says
	 * whether the product, the price or the audience does.
	 */
	let {
		view,
		product,
		desk,
		act,
		make,
		busy,
		onBack
	}: {
		view: ShopView;
		product: ProductView;
		desk: boolean;
		act: ShopAction;
		make: ShopTimedAction;
		busy: string | null;
		onBack: () => void;
	} = $props();

	let listing = $derived(product.listing);
	const supplierOf = (id: string) => view.suppliers.find((s) => s.id === id)!;

	// The form starts from what's up, or from what it goes for
	let supplierId = $state(untrack(() => product.listing?.supplierId ?? product.offers.find((o) => !supplierOf(o.supplierId).problem)?.supplierId ?? product.offers[0].supplierId));
	let price = $state<number | null>(untrack(() => product.listing?.price ?? product.worth));
	let audience = $state<AudienceId | null>(untrack(() => product.listing?.ad?.audience ?? null));
	let angle = $state<AngleId | null>(untrack(() => product.listing?.ad?.angle ?? null));
	let budget = $state<number>(untrack(() => product.listing?.budget || AD_BUDGETS[1]));

	let offer = $derived(product.offers.find((o) => o.supplierId === supplierId) ?? product.offers[0]);
	let supplier = $derived(supplierOf(offer.supplierId));
	let margin = $derived(price ? Math.round((price * (1 - SHOP_FEE) - offer.cost) * 100) / 100 : 0);
	let changed = $derived(!!listing && (listing.supplierId !== supplierId || listing.price !== price));

	let days = $derived([...product.days].reverse());
	const rate = (d: { visitors: number; orders: number }) => (d.visitors > 0 ? `${((d.orders / d.visitors) * 100).toFixed(1)}%` : '–');
</script>

<div class="space-y-7">
	<div>
		<button class="text-sm text-[var(--text-muted)] {LINK_BUTTON}" onclick={onBack}>← All products</button>
		<div class="flex items-start gap-4 mt-3">
			<span class="text-5xl" aria-hidden="true">{product.emoji}</span>
			<div class="min-w-0">
				<h2 class="text-xl font-semibold text-[var(--text-primary)]">{product.name}</h2>
				<p class="text-sm text-[var(--text-secondary)]">{product.pitch}</p>
				<p class="text-xs mt-1.5">
					<span class={TONE[product.trend.tone]}>{product.trend.label}</span>
					{#if product.copycats > 0}<span class="text-[var(--warning)]"> · {product.copycats} {product.copycats === 1 ? 'shop has' : 'shops have'} copied you</span>{/if}
				</p>
			</div>
		</div>
	</div>

	{#if days.length > 0}
		<section>
			<h3 class={HEADING}>The last week</h3>
			<div class="{CARD} overflow-x-auto">
				<table class="w-full text-sm tabular-nums">
					<thead>
						<tr class="text-xs text-[var(--text-muted)] border-b border-[var(--border-primary)]">
							<th class="text-left font-normal px-3 py-2">Day</th>
							<th class="text-right font-normal px-2 py-2">Visitors</th>
							<th class="text-right font-normal px-2 py-2">Bought</th>
							<th class="text-right font-normal px-2 py-2">Orders</th>
							<th class="text-right font-normal px-2 py-2">Ads</th>
							<th class="text-right font-normal px-3 py-2">Profit</th>
						</tr>
					</thead>
					<tbody>
						{#each days as d (d.day)}
							<tr class="border-b border-[var(--border-primary)] last:border-b-0 text-[var(--text-secondary)]">
								<td class="px-3 py-2">{weekdayLabel(d.day).slice(0, 3)}</td>
								<td class="text-right px-2 py-2">{d.visitors}</td>
								<td class="text-right px-2 py-2">{rate(d)}</td>
								<td class="text-right px-2 py-2">
									{d.orders}{#if d.returned > 0}<span class="text-[var(--text-muted)]" title="Sent back">, {d.returned} back</span>{/if}{#if d.cancelled > 0}<span class="text-[var(--error)]" title="You couldn't pay the supplier">, {d.cancelled} cancelled</span>{/if}
								</td>
								<td class="text-right px-2 py-2">{formatMoney(d.ads)}</td>
								<td class="text-right px-3 py-2 {gainClass(d.profit)}">{signed(d.profit)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="text-xs text-[var(--text-muted)] mt-2">
				Few visitors: it's the ad. Visitors who don't buy: it's the product, the price, or the wrong people. {product.total ? `${signed(product.total.profit)} in all.` : ''}
			</p>
		</section>
	{/if}

	<section>
		<h3 class={HEADING}>Supplier and price</h3>
		<div class="space-y-2" role="radiogroup" aria-label="Supplier">
			{#each product.offers as o (o.supplierId)}
				{@const s = supplierOf(o.supplierId)}
				<div class="{CARD} px-4 py-3 {supplierId === o.supplierId ? '!border-[var(--accent-primary)]' : ''} {s.problem ? 'opacity-60' : ''}">
					<button
						type="button"
						role="radio"
						aria-checked={supplierId === o.supplierId}
						disabled={!!s.problem}
						class="w-full flex items-baseline justify-between gap-3 text-left"
						onclick={() => (supplierId = o.supplierId)}
					>
						<span class="text-sm font-medium text-[var(--text-primary)]">{s.name}</span>
						<span class="text-sm text-[var(--text-primary)] tabular-nums whitespace-nowrap">{costLabel(o.cost, s.veil)}</span>
					</button>
					<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-1 text-xs text-[var(--text-muted)]">
						<span>{s.problem ?? `${s.days} days in the post`}</span>
						{#if o.sample?.word}
							<span class={TONE[o.sample.word.tone]}>Sample: {o.sample.word.label}</span>
						{:else if o.sample}
							<span>Sample here {dayWord(o.sample.day, view.game.day)}</span>
						{:else if !s.problem}
							<button class={LINK_BUTTON} disabled={busy !== null} onclick={() => act(`sample:${o.supplierId}`, 'sample', { productId: product.id, supplierId: o.supplierId })}>
								Order a sample · {costLabel(Math.round((o.cost + SAMPLE_POSTAGE) * 100) / 100, s.veil)} · {SAMPLE_DAYS} days
							</button>
						{/if}
					</div>
				</div>
			{/each}
		</div>

		<div class="flex flex-wrap items-end gap-3 mt-4">
			<label class="w-32">
				<span class="text-xs text-[var(--text-muted)]">Your price, $</span>
				<input type="number" min="1" step="1" bind:value={price} class="{INPUT} mt-1.5" />
			</label>
			<p class="text-xs text-[var(--text-muted)] pb-2.5 flex-1 min-w-40">
				People pay around {formatMoney(product.worth)}.
				<span class={margin > 0 ? '' : 'text-[var(--error)]'}>{margin > 0 ? `${formatMoney(margin)} a sale is yours, before ads and refunds.` : 'You lose money on every sale.'}</span>
			</p>
		</div>
		<div class="flex flex-wrap gap-3 mt-4">
			{#if listing}
				<button class={PRIMARY_BUTTON} disabled={!changed || !price || busy !== null} onclick={() => act('change', 'listing', { productId: product.id, price, supplierId })}>Save</button>
				<button class={SECONDARY_BUTTON} disabled={busy !== null} onclick={() => act('remove', 'listing', { productId: product.id, remove: true })}>Take it down</button>
			{:else if desk}
				<button class={PRIMARY_BUTTON} disabled={!price || !!supplier.problem || busy !== null} onclick={() => make('list', 'Borrowing the photos…', 'list', { productId: product.id, supplierId, price })}>
					Put it up · {durationLabel(LISTING_MINUTES)}
				</button>
			{:else}
				<p class="text-sm text-[var(--text-muted)]">You put products up on your home computer.</p>
			{/if}
		</div>
	</section>

	{#if listing}
		<section>
			<h3 class={HEADING}>Its ad</h3>
			{#if listing.ad}
				<div class="{CARD} p-4 mb-4">
					<p class="text-sm text-[var(--text-primary)]">{getAngle(listing.ad.angle)?.label}, for {getAudience(listing.ad.audience)?.label.toLowerCase()}</p>
					<p class="text-xs mt-0.5 {TONE[listing.ad.wear.tone]}">{listing.ad.wear.label}</p>
					{#if listing.ad.comments.length > 0}
						<ul class="mt-3 pl-3 border-l border-[var(--border-secondary)] space-y-1.5 text-sm text-[var(--text-secondary)]" aria-label="What people write under it">
							{#each listing.ad.comments as comment (comment)}<li>"{comment}"</li>{/each}
						</ul>
					{:else}
						<p class="text-xs text-[var(--text-muted)] mt-3">Nobody has written under it yet. Give it a couple of days.</p>
					{/if}
					<p class="text-xs text-[var(--text-muted)] mt-4 mb-2">Spent on it a day</p>
					<div class="flex flex-wrap gap-2">
						{#each AD_BUDGETS as b (b)}
							<button class={chipClass(listing.budget === b)} aria-pressed={listing.budget === b} disabled={busy !== null} onclick={() => listing!.budget !== b && act('budget', 'listing', { productId: product.id, budget: b })}>
								{b === 0 ? 'Paused' : formatMoney(b)}
							</button>
						{/each}
					</div>
				</div>
			{:else}
				<p class="text-sm text-[var(--text-secondary)] mb-4">It has none, so nobody knows it's there.</p>
			{/if}

			{#if desk}
				<div class="{CARD} p-4 space-y-4">
					<div>
						<p class="text-xs text-[var(--text-muted)] mb-2">{listing.ad ? 'A new ad, for' : 'An ad for'}</p>
						<div class="flex flex-wrap gap-2">
							{#each AUDIENCES as a (a.id)}
								<button class={chipClass(audience === a.id)} aria-pressed={audience === a.id} onclick={() => (audience = a.id)}>{a.label}</button>
							{/each}
						</div>
					</div>
					<div>
						<p class="text-xs text-[var(--text-muted)] mb-2">How it goes</p>
						<div class="grid grid-cols-1 @lg:grid-cols-2 gap-2">
							{#each ANGLES as a (a.id)}
								<button
									class="px-3 py-2 rounded-xl border text-left transition {angle === a.id ? 'border-[var(--accent-primary)] bg-[var(--bg-tertiary)]' : 'border-[var(--border-primary)] hover:border-[var(--border-secondary)]'}"
									aria-pressed={angle === a.id}
									onclick={() => (angle = a.id)}
								>
									<span class="block text-sm text-[var(--text-primary)]">{a.label}</span>
									<span class="block text-xs text-[var(--text-muted)]">{a.blurb}</span>
								</button>
							{/each}
						</div>
					</div>
					{#if !listing.ad}
						<div>
							<p class="text-xs text-[var(--text-muted)] mb-2">Spend on it a day</p>
							<div class="flex flex-wrap gap-2">
								{#each AD_BUDGETS.filter((b) => b > 0) as b (b)}
									<button class={chipClass(budget === b)} aria-pressed={budget === b} onclick={() => (budget = b)}>{formatMoney(b)}</button>
								{/each}
							</div>
						</div>
					{/if}
					<button
						class={PRIMARY_BUTTON}
						disabled={!audience || !angle || busy !== null}
						onclick={() => make('ad', 'Filming it again…', 'ad', { productId: product.id, audience, angle, budget: listing!.ad ? listing!.budget : budget })}
					>
						Make the ad · {durationLabel(AD_MINUTES)}
					</button>
					<p class="text-xs text-[var(--text-muted)]">Every audience has something it can't stand. Creativity makes better ads, and all of them wear out in about a week.</p>
				</div>
			{:else}
				<p class="text-xs text-[var(--text-muted)]">Ads are made on your home computer.</p>
			{/if}
		</section>
	{/if}
</div>
