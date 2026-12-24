<script lang="ts">
	import { weekdayLabel } from '$lib/game/clock';
	import { excuseChance } from '$lib/game/dropship';
	import { formatMoney } from '$lib/game/money';
	import { SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { CARD, HEADING } from '../markets/shared';
	import type { ShopAction, ShopView } from './shared';

	/** The people you sell to: those who've written and want an answer, then the reviews. */
	let { view, act, busy }: { view: ShopView; act: ShopAction; busy: string | null } = $props();

	const productOf = (id: string) => view.products.find((p) => p.id === id);
	let believes = $derived(Math.round(excuseChance(view.game.skills) * 100));
	const ENDED = { refunded: 'You gave the money back', excused: 'They believed you', angry: 'One star' } as const;
</script>

<div class="space-y-7">
	<section>
		<h3 class={HEADING}>Waiting for an answer</h3>
		{#if view.tickets.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nobody has written. Enjoy it.</p>
		{:else}
			<div class="space-y-3">
				{#each view.tickets as t (t.id)}
					<article class="{CARD} p-4">
						<p class="text-xs text-[var(--text-muted)]">
							{t.customer} · {productOf(t.productId)?.emoji ?? ''} {productOf(t.productId)?.name ?? ''} · {t.daysLeft <= 1 ? "won't wait past today" : `will wait ${t.daysLeft} days`}
						</p>
						<p class="text-sm text-[var(--text-primary)] mt-2">{t.text}</p>
						<div class="flex flex-wrap gap-2 mt-4">
							<button class={SECONDARY_BUTTON} disabled={busy !== null || view.game.money < t.price} onclick={() => act(`refund:${t.id}`, 'ticket', { ticketId: t.id, refund: true })}>
								Give back {formatMoney(t.price)}
							</button>
							<button class="{SECONDARY_BUTTON} !whitespace-normal text-left" disabled={busy !== null} onclick={() => act(`excuse:${t.id}`, 'ticket', { ticketId: t.id, refund: false })}>"{t.excuse}"</button>
						</div>
					</article>
				{/each}
			</div>
			<p class="text-xs text-[var(--text-muted)] mt-3">Someone with your charm is believed {believes}% of the time. Anyone else leaves one star.</p>
		{/if}
	</section>

	<section>
		<h3 class={HEADING}>What they say</h3>
		{#if view.messages.length === 0}
			<p class="text-sm text-[var(--text-muted)]">No reviews yet.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each view.messages as m (m.id)}
					<div class="px-4 py-3">
						<p class="text-xs text-[var(--text-muted)]">
							{#if m.stars}<span class="text-[var(--text-primary)]" aria-label="{m.stars} out of 5">{'★'.repeat(m.stars)}{'☆'.repeat(5 - m.stars)}</span> ·{/if}
							{m.customer} · {productOf(m.productId)?.name ?? 'Something you sold'} · {weekdayLabel(m.day).slice(0, 3)}, day {m.day}
						</p>
						<p class="text-sm text-[var(--text-secondary)] mt-1">{m.text}</p>
						{#if m.state && m.state !== 'open'}<p class="text-xs text-[var(--text-muted)] mt-1">{ENDED[m.state]}. {m.outcome}</p>{/if}
					</div>
				{/each}
			</div>
		{/if}
	</section>
</div>
