<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { HOMES, REALTY_LOCATION_ID, SIGN_LEASE_HOURS, getHome, moveInCost } from '$lib/game/homes';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Where you live, in the city page's Do here: what you owe (payable from
	 * anywhere), and at the estate agent the listings up and down the ladder.
	 */
	let {
		game,
		part = 'all'
	}: {
		game: Game;
		/** 'owed': only the rent you owe (the phone's Wallet). 'listings': only the estate agent's homes (Do here). */
		part?: 'all' | 'owed' | 'listings';
	} = $props();

	const city = getCityActions();

	let home = $derived(getHome(game.homeId));
	let atAgent = $derived(game.locationId === REALTY_LOCATION_ID);
	let agentOpen = $derived(isOpenAt(getLocation(REALTY_LOCATION_ID), game.hour));

	async function pay() {
		const owed = game.rentOwed;
		const result = await city.act('pay-rent', `/api/games/${game.id}/home/pay`);
		if (result) city.setNotice(`You paid off ${formatMoney(owed)} of rent.`);
	}

	async function moveIn(homeId: string) {
		const target = getHome(homeId);
		if (!target) return;
		if (!confirm(`Rent the ${target.name} for ${formatMoney(target.weeklyRent)} a week? ${formatMoney(moveInCost(target))} up front.`)) return;
		const result = await city.passTime(`move:${homeId}`, `Signing the lease…`, getLocation(REALTY_LOCATION_ID).name, `/api/games/${game.id}/home/move`, {
			body: { homeId }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `The ${target.name} is yours. Next rent ${weekdayLabel(result.game.rentDueDay)}.`);
	}
</script>

{#if game.rentOwed > 0 && part !== 'listings'}
	<ActionRow title="Rent owed" detail="{formatMoney(game.rentOwed)} · {game.missedRent} missed {game.missedRent === 1 ? 'week' : 'weeks'} in a row">
		{#if game.money < game.rentOwed}
			<span class="text-xs text-[var(--text-muted)]">Not enough money</span>
		{:else}
			<button onclick={pay} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'pay-rent' ? 'Paying…' : `Pay ${formatMoney(game.rentOwed)}`}
			</button>
		{/if}
	</ActionRow>
{/if}

{#if atAgent && part !== 'owed'}
	<h3 class={SECTION_HEADING}>Homes for rent</h3>
	{#each HOMES as listing (listing.id)}
		{@const mine = listing.id === home?.id}
		{@const cost = moveInCost(listing)}
		<ActionRow
			title="{listing.name}{mine ? ' · Your home' : ''}"
			detail="{formatMoney(listing.weeklyRent)} a week · {formatMoney(cost)} to move in"
			highlight={mine}
		>
			{#if mine}
				<span class="text-xs text-[var(--text-muted)]">You live here</span>
			{:else if !agentOpen}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if game.rentOwed > 0}
				<span class="text-xs text-[var(--text-muted)]">Pay what you owe first</span>
			{:else if game.money < cost}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => moveIn(listing.id)} disabled={city.busy() !== null} class={home && listing.tier < home.tier ? SECONDARY_BUTTON : PRIMARY_BUTTON}>
					{city.busy() === `move:${listing.id}` ? 'Signing…' : `Rent · ${SIGN_LEASE_HOURS} ${SIGN_LEASE_HOURS === 1 ? 'hour' : 'hours'}`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{listing.pitch}</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}
