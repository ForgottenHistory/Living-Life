<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { OUTCOME_LABEL, betProblem, cardRank, cardSuit, handValue, isRedSuit } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import WinBanner from './WinBanner.svelte';
	import { type Hand, type Play } from './shared';

	/** One hand at a time against the dealer, on the baize; the hand stays on the table between visits. */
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
			class="w-12 h-[4.5rem] @md:w-14 @md:h-20 rounded-lg bg-[var(--casino-cream)] border border-[var(--casino-gold-deep)] flex flex-col items-center justify-center font-black shadow-[0_4px_10px_rgba(0,0,0,0.5)] animate-slide-up {isRedSuit(
				c
			)
				? 'text-[var(--casino-red)]'
				: 'text-[var(--casino-ink)]'}"
		>
			<span class="text-lg leading-none">{cardRank(c)}</span>
			<span class="text-xl leading-none">{cardSuit(c)}</span>
		</div>
	{:else}
		<div
			class="w-12 h-[4.5rem] @md:w-14 @md:h-20 rounded-lg border-2 border-[var(--casino-gold)] shadow-[0_4px_10px_rgba(0,0,0,0.5)] bg-[repeating-linear-gradient(45deg,var(--casino-red)_0_6px,var(--casino-red-deep)_6px_12px)]"
			aria-label="Face down"
		></div>
	{/if}
{/snippet}

<div class="space-y-4">
	{#if !inPlay}
		<BetPicker kind="blackjack" bind:bet {money} disabled={busy} />
	{/if}

	<div class="relative casino-felt p-5 space-y-5 overflow-hidden">
		<p class="text-center text-xs font-black uppercase tracking-[0.25em] text-[var(--casino-gold-light)]/80">Blackjack pays 3 to 2 · Dealer stands on 17</p>
		{#if hand}
			<div>
				<h3 class="text-xs font-black uppercase tracking-[0.2em] text-[var(--casino-gold-light)] mb-2">
					Dealer{hand.outcome ? ` · ${handValue(hand.dealer.filter((c): c is string => c !== null)).total}` : ''}
				</h3>
				<div class="flex gap-2 flex-wrap">
					{#each hand.dealer as c, i (i)}{@render card(c)}{/each}
				</div>
			</div>
			<div>
				<h3 class="text-xs font-black uppercase tracking-[0.2em] text-[var(--casino-gold-light)] mb-2">
					You · {handValue(hand.player).total}{hand.doubled ? ' · doubled' : ''} · {formatMoney(hand.stake)} on the table
				</h3>
				<div class="flex gap-2 flex-wrap">
					{#each hand.player as c, i (i)}{@render card(c)}{/each}
				</div>
			</div>
			{#if hand.outcome}
				{#key hand}
					<WinBanner net={(hand.returned ?? 0) - hand.stake} stake={hand.stake} label={OUTCOME_LABEL[hand.outcome]} />
				{/key}
			{/if}
		{:else}
			<p class="text-center text-sm font-bold text-[var(--casino-cream)]">Double on your first two cards. Beat the dealer to 21.</p>
		{/if}
		<div class="flex gap-2 flex-wrap justify-center">
			{#if inPlay && hand}
				<button type="button" onclick={() => play('blackjack/hit')} disabled={busy} class="casino-btn">Hit</button>
				<button type="button" onclick={() => play('blackjack/stand')} disabled={busy} class="casino-btn-alt">Stand</button>
				{#if hand.player.length === 2}
					<button type="button" onclick={() => play('blackjack/double')} disabled={busy || money < hand.stake} class="casino-btn-alt">
						Double · {formatMoney(hand.stake)}
					</button>
				{/if}
			{:else}
				<button type="button" onclick={() => play('blackjack/deal', { bet })} disabled={busy || issue !== null} class="casino-btn casino-btn-pulse">
					{busy ? 'Dealing…' : `Deal · ${formatMoney(bet)}`}
				</button>
			{/if}
		</div>
	</div>
</div>
