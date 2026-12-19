<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { sleepPlaceId } from '$lib/game/homes';
	import { skillLabel } from '$lib/game/skills';
	import { BUY_VEHICLE_HOURS, VEHICLES, VEHICLE_SHOP_ID, getVehicle, tradeInValue } from '$lib/game/transport';
	import { CLOTHING_STORE_ID, OUTFITS, SHOPPING_HOURS, getOutfit, parseWardrobe, tierLabel } from '$lib/game/wardrobe';
	import { eventsAt, occurrenceDay, occurrenceKey } from '$lib/game/events';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * City life in the city page's Do here: what's on here that you can take
	 * part in, the dealer's vehicles, the clothing store's rails, and at home
	 * your wardrobe.
	 */
	let { game }: { game: Game } = $props();

	const city = getCityActions();

	const hoursWord = (h: number) => `${h} ${h === 1 ? 'hour' : 'hours'}`;

	let vehicle = $derived(getVehicle(game.vehicleId));
	let outfit = $derived(getOutfit(game.outfitId));
	let owned = $derived(parseWardrobe(game.wardrobe));
	let here = $derived(getLocation(game.locationId));
	let openNow = $derived(isOpenAt(here, game.hour));
	let atHome = $derived(game.locationId === sleepPlaceId(game.homeId));
	let joinable = $derived(eventsAt(game.locationId, game.day, game.hour).filter((e) => e.action));

	async function join(eventId: string, name: string) {
		const result = await city.passTime(`event:${eventId}`, `${name}…`, here.name, `/api/games/${game.id}/event`, {
			body: { eventId }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? result.outcome);
	}

	async function buyVehicle(id: string) {
		const target = getVehicle(id);
		if (!target) return;
		const cost = Math.max(0, target.price - tradeInValue(vehicle));
		const trade = vehicle ? ` (your ${vehicle.name.toLowerCase()} traded in)` : '';
		const running = target.weeklyCost > 0 ? ` Running costs ${formatMoney(target.weeklyCost)} a week.` : '';
		if (!confirm(`Buy the ${target.name.toLowerCase()} for ${formatMoney(cost)}${trade}?${running}`)) return;
		const result = await city.passTime(`vehicle:${id}`, 'Doing the paperwork…', here.name, `/api/games/${game.id}/vehicle/buy`, {
			body: { vehicleId: id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `The ${target.name.toLowerCase()} is yours. ${durationLabel(target.travelMinutes)} to get anywhere now.`);
	}

	async function buyOutfit(id: string) {
		const target = getOutfit(id);
		const result = await city.passTime(`outfit:${id}`, 'Trying things on…', here.name, `/api/games/${game.id}/outfit/buy`, {
			body: { outfitId: id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You walk out in ${target.looks}.`);
	}

	async function wear(id: string) {
		const result = await city.act(`wear:${id}`, `/api/games/${game.id}/outfit/wear`, { outfitId: id });
		if (result) city.setNotice(`You change into ${getOutfit(id).looks}.`);
	}
</script>

{#each joinable as event (event.id)}
	{@const action = event.action!}
	{@const held = occurrenceDay(event, game.day, game.hour)}
	{@const done = held !== null && game.eventDone === occurrenceKey(event, held)}
	{@const fee = action.cost ?? 0}
	<ActionRow
		title="{event.name} · {action.label}"
		detail="{durationLabel(action.minutes)} · trains {skillLabel(action.skill).toLowerCase()}{fee > 0 ? ` · ${formatMoney(fee)} to enter` : ''}"
		highlight
	>
		{#if done}
			<span class="text-xs text-[var(--text-muted)]">Already taken part</span>
		{:else if !openNow}
			<span class="text-xs text-[var(--text-muted)]">Closed</span>
		{:else if game.money < fee}
			<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
		{:else}
			<button onclick={() => join(event.id, action.label)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === `event:${event.id}` ? 'Going…' : action.label}
			</button>
		{/if}
		{#snippet below()}
			<p class="text-sm text-[var(--text-secondary)] mt-2">{action.blurb}.</p>
		{/snippet}
	</ActionRow>
{/each}

{#if game.locationId === VEHICLE_SHOP_ID}
	<h3 class={SECTION_HEADING}>Vehicles for sale</h3>
	{#each VEHICLES as listing (listing.id)}
		{@const mine = listing.id === vehicle?.id}
		{@const cost = Math.max(0, listing.price - tradeInValue(vehicle))}
		<ActionRow
			title="{listing.name}{mine ? ' · Yours' : ''}"
			detail="{formatMoney(listing.price)}{vehicle && !mine ? ` · ${formatMoney(cost)} after trade-in` : ''} · {durationLabel(listing.travelMinutes)} to get anywhere{listing.weeklyCost > 0 ? ` · ${formatMoney(listing.weeklyCost)} a week to run` : ''}"
			highlight={mine}
		>
			{#if mine}
				<span class="text-xs text-[var(--text-muted)]">You own this</span>
			{:else if !openNow}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if game.money < cost}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => buyVehicle(listing.id)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `vehicle:${listing.id}` ? 'Buying…' : `Buy · ${hoursWord(BUY_VEHICLE_HOURS)}`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{listing.pitch}</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}

{#if game.locationId === CLOTHING_STORE_ID}
	<h3 class={SECTION_HEADING}>Clothes</h3>
	{#each OUTFITS.filter((o) => o.price > 0) as item (item.id)}
		{@const have = owned.includes(item.id)}
		<ActionRow
			title="{item.name}{item.id === outfit.id ? ' · Wearing' : have ? ' · Yours' : ''}"
			detail="{tierLabel(item.tier)} · {formatMoney(item.price)}"
			highlight={item.id === outfit.id}
		>
			{#if have}
				<span class="text-xs text-[var(--text-muted)]">In your wardrobe</span>
			{:else if !openNow}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if game.money < item.price}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => buyOutfit(item.id)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `outfit:${item.id}` ? 'Buying…' : `Buy · ${hoursWord(SHOPPING_HOURS)}`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{item.looks[0].toUpperCase()}{item.looks.slice(1)}.</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}

{#if atHome && owned.length > 1}
	<ActionRow title="Wardrobe" detail="Wearing {outfit.name.toLowerCase()} · {tierLabel(outfit.tier)}">
		{#snippet below()}
			<div class="flex flex-wrap gap-2 mt-3">
				{#each owned.map(getOutfit) as item (item.id)}
					<button
						onclick={() => item.id !== outfit.id && wear(item.id)}
						disabled={city.busy() !== null}
						aria-pressed={item.id === outfit.id}
						class={item.id === outfit.id ? PRIMARY_BUTTON : SECONDARY_BUTTON}
					>
						{item.name}
					</button>
				{/each}
			</div>
		{/snippet}
	</ActionRow>
{/if}
