<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, hoursLabel, isOpenAt } from '$lib/game/city';
	import { hourLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { CASINO_LOCATION_ID } from '$lib/game/casino';
	import { LOTTERY_DRAW_HOUR, LOTTERY_LOCATION_ID, LOTTERY_TICKET_PRICE, LOTTERY_PRIZES, nextDrawDay } from '$lib/game/lottery';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Money games in the city page's Do here: at the casino, the way to its
	 * tables; at the supermarket, a lottery ticket from the till.
	 */
	let { game, pendingTickets }: { game: Game; pendingTickets: number } = $props();

	const city = getCityActions();

	let atLottery = $derived(game.locationId === LOTTERY_LOCATION_ID);
	let shopOpen = $derived(isOpenAt(getLocation(LOTTERY_LOCATION_ID), game.hour));
	let casino = $derived(getLocation(CASINO_LOCATION_ID));
	let atCasino = $derived(game.locationId === CASINO_LOCATION_ID);
	let casinoOpen = $derived(isOpenAt(casino, game.hour));
	let drawDay = $derived(nextDrawDay(game.day, game.hour));
	let count = $state(1);
	let cost = $derived(Math.max(0, Math.floor(count || 0)) * LOTTERY_TICKET_PRICE);

	async function buyTickets() {
		const n = Math.floor(count);
		const result = await city.act('lottery', `/api/games/${game.id}/lottery`, { count: n });
		if (result) {
			city.setNotice(
				`You bought ${n} lottery ${n === 1 ? 'ticket' : 'tickets'} for ${weekdayLabel(result.drawDay)}'s draw. Good luck.`
			);
		}
	}
</script>

{#if atCasino}
	<ActionRow title="Play at the tables" detail="Slots, roulette, blackjack · {hoursLabel(casino)} · a few minutes a round">
		{#if casinoOpen}
			<a href="/casino" class={PRIMARY_BUTTON}>Play…</a>
		{:else}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{/if}
	</ActionRow>
{/if}

{#if atLottery}
	<ActionRow
		title="Lottery ticket"
		detail="{formatMoney(LOTTERY_TICKET_PRICE)} each · drawn {weekdayLabel(drawDay)} at {hourLabel(LOTTERY_DRAW_HOUR)} · jackpot {formatMoney(LOTTERY_PRIZES[6])}{pendingTickets > 0
			? ` · ${pendingTickets} waiting on a draw`
			: ''}"
	>
		{#if shopOpen}
			<input
				type="number"
				min="1"
				step="1"
				bind:value={count}
				aria-label="How many tickets"
				class="w-16 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm tabular-nums"
			/>
			<button
				onclick={buyTickets}
				disabled={city.busy() !== null || !(count >= 1) || cost > game.money}
				class={SECONDARY_BUTTON}
			>
				{city.busy() === 'lottery' ? 'Buying…' : `Buy · ${formatMoney(cost)}`}
			</button>
		{:else}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{/if}
	</ActionRow>
{/if}
