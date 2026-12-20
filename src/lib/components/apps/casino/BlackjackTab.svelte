<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { OUTCOME_LABEL, betProblem, cardRank, cardSuit, handValue, isRedSuit } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import { CARD, HEADING, gainClass, signed, type Hand, type Play } from './shared';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';

	/** One hand at a time against the dealer; the hand stays on the table between visits. */
	let {
		money,
		bet = $bindable(),
		busy,
		hand,
		play
	}: { money: number; bet: number; busy: boolean; hand: Hand | null; play: Play } = $props();

	let inPlay = $derived(hand !== null && hand.outcome === null);
	let issue = $derived(betProblem('blackjack', bet, money));
</script>

{#snippet card(c: string | null)}
	{#if c}
		<div
			class="w-12 h-[4.5rem] @md:w-14 @md:h-20 rounded-lg bg-[var(--text-primary)] flex flex-col items-center justify-center font-bold shadow-lg {isRedSuit(c)
				? 'text-[var(--error)]'
				: 'text-[var(--on-accent)]'}"
		>
			<span class="text-lg leading-none">{cardRank(c)}</span>
			<span class="text-xl leading-none">{cardSuit(c)}</span>
		</div>
	{:else}
		<div class="w-12 h-[4.5rem] @md:w-14 @md:h-20 rounded-lg bg-[var(--bg-tertiary)] border-2 border-[var(--border-secondary)] shadow-lg" aria-label="Face down"></div>
	{/if}
{/snippet}

<div class="space-y-4">
	{#if !inPlay}
		<BetPicker kind="blackjack" bind:bet {money} disabled={busy} />
	{/if}

	<div class="{CARD} p-5 space-y-5">
		{#if hand}
			<div>
				<h3 class={HEADING}>
					Dealer{hand.outcome ? ` · ${handValue(hand.dealer.filter((c): c is string => c !== null)).total}` : ''}
				</h3>
				<div class="flex gap-2 flex-wrap">
					{#each hand.dealer as c, i (i)}{@render card(c)}{/each}
				</div>
			</div>
			<div>
				<h3 class={HEADING}>
					You · {handValue(hand.player).total}{hand.doubled ? ' · doubled' : ''} · {formatMoney(hand.stake)} staked
				</h3>
				<div class="flex gap-2 flex-wrap">
					{#each hand.player as c, i (i)}{@render card(c)}{/each}
				</div>
			</div>
			{#if hand.outcome}
				<p class="text-lg font-semibold tabular-nums {gainClass((hand.returned ?? 0) - hand.stake)}">
					{OUTCOME_LABEL[hand.outcome]} · {signed((hand.returned ?? 0) - hand.stake)}
				</p>
			{/if}
		{:else}
			<p class="text-sm text-[var(--text-muted)]">Dealer stands on 17. Blackjack pays 3:2. Double on your first two cards.</p>
		{/if}
		<div class="flex gap-2 flex-wrap">
			{#if inPlay && hand}
				<button type="button" onclick={() => play('blackjack/hit')} disabled={busy} class={PRIMARY_BUTTON}>Hit</button>
				<button type="button" onclick={() => play('blackjack/stand')} disabled={busy} class={SECONDARY_BUTTON}>Stand</button>
				{#if hand.player.length === 2}
					<button type="button" onclick={() => play('blackjack/double')} disabled={busy || money < hand.stake} class={SECONDARY_BUTTON}>
						Double · {formatMoney(hand.stake)}
					</button>
				{/if}
			{:else}
				<button type="button" onclick={() => play('blackjack/deal', { bet })} disabled={busy || issue !== null} class={PRIMARY_BUTTON}>
					{busy ? 'Dealing…' : `Deal · ${formatMoney(bet)}`}
				</button>
			{/if}
		</div>
	</div>
</div>
