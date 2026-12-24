<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { PropertyView } from '$lib/server/services/propertyService';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';
	import { REALTY_LOCATION_ID } from '$lib/game/homes';
	import { PROPERTIES, PROPERTY_DEAL_HOURS, type PropertyDef } from '$lib/game/properties';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Property to let out, in the city page's Do here at Keystone Realty: the
	 * listings to buy, and selling the ones you own. What they bring in is in
	 * the phone (PropertyCard).
	 */
	let { game, property }: { game: Game; property: PropertyView } = $props();

	const city = getCityActions();

	let agent = $derived(getLocation(REALTY_LOCATION_ID));
	let atAgent = $derived(game.locationId === REALTY_LOCATION_ID);
	let agentOpen = $derived(isOpenAt(agent, game.hour));

	const DEAL_TIME = `${PROPERTY_DEAL_HOURS} ${PROPERTY_DEAL_HOURS === 1 ? 'hour' : 'hours'}`;

	async function buy(def: PropertyDef) {
		if (!confirm(`Buy the ${def.name} for ${formatMoney(def.price)}?`)) return;
		const result = await city.passTime(`prop-buy:${def.id}`, 'Signing the papers…', agent.name, `/api/games/${game.id}/property/buy`, {
			body: { propertyId: def.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `The ${def.name} is yours. The rent comes in every Monday.`);
	}

	async function sell(def: PropertyDef, value: number) {
		if (!confirm(`Sell the ${def.name} for ${formatMoney(value)}, plus this week's rent so far?`)) return;
		const result = await city.passTime(`prop-sell:${def.id}`, 'Signing the papers…', agent.name, `/api/games/${game.id}/property/sell`, {
			body: { propertyId: def.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You sold the ${def.name} for ${formatMoney(result.received)}.`);
	}
</script>

{#if atAgent}
	<h3 class={SECTION_HEADING}>Property to let out</h3>
	{#each PROPERTIES as def (def.id)}
		{@const yours = property.owned.find((p) => p.propertyId === def.id) ?? null}
		<ActionRow
			title="{def.name}{yours ? ' · Yours' : ''}"
			detail={yours
				? `Brings in ${formatMoney(yours.weekly.net)} a week · sells for ${formatMoney(yours.saleValue)}`
				: `${formatMoney(def.price)} · brings in ${formatMoney(def.weeklyRent - def.weeklyUpkeep)} a week after upkeep`}
			highlight={yours !== null}
		>
			{#if !agentOpen}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if yours}
				<button onclick={() => sell(def, yours.saleValue)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
					{city.busy() === `prop-sell:${def.id}` ? 'Selling…' : `Sell · ${DEAL_TIME}`}
				</button>
			{:else if game.money < def.price}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => buy(def)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `prop-buy:${def.id}` ? 'Buying…' : `Buy · ${DEAL_TIME}`}
				</button>
			{/if}
			{#snippet below()}
				{#if !yours}<p class="text-sm text-[var(--text-secondary)] mt-2">{def.pitch}</p>{/if}
			{/snippet}
		</ActionRow>
	{/each}
{/if}
