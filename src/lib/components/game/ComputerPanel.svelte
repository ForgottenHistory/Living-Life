<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, isOpenAt } from '$lib/game/city';
	import { durationLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import {
		BUY_COMPUTER_HOURS,
		COMPUTERS,
		ELECTRONICS_STORE_ID,
		SETUP_MINUTES,
		computerReady,
		computerTradeIn,
		getComputer
	} from '$lib/game/computer';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * The home computer in the city page's Do here: the store's shelf at
	 * Circuit & Byte, and at home setting it up or sitting down at it
	 * (the desktop at /computer).
	 */
	let { game }: { game: Game } = $props();

	const city = getCityActions();

	let computer = $derived(getComputer(game.computerId));
	let here = $derived(getLocation(game.locationId));
	let openNow = $derived(isOpenAt(here, game.hour));
	let atHome = $derived(game.homeId !== null && game.locationId === game.homeId);
	let ready = $derived(computerReady(game));

	async function buy(id: string) {
		const target = getComputer(id);
		if (!target) return;
		const cost = Math.max(0, target.price - computerTradeIn(computer));
		const trade = computer ? ` (your ${computer.name.toLowerCase()} traded in)` : '';
		if (!confirm(`Buy the ${target.name.toLowerCase()} for ${formatMoney(cost)}${trade}?`)) return;
		const result = await city.passTime(`computer:${id}`, 'At the till…', here.name, `/api/games/${game.id}/computer/buy`, {
			body: { computerId: id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `The ${target.name.toLowerCase()} is yours. Set it up at home.`);
	}

	async function setUp() {
		const result = await city.passTime('computer-setup', 'Unboxing, plugging in, updating…', here.name, `/api/games/${game.id}/computer/setup`);
		if (result) city.setNotice(city.passedOutNotice(result) ?? `Your ${computer?.name.toLowerCase() ?? 'computer'} is set up.`);
	}
</script>

{#if game.locationId === ELECTRONICS_STORE_ID}
	<h3 class={SECTION_HEADING}>Computers</h3>
	{#each COMPUTERS as listing (listing.id)}
		{@const mine = listing.id === computer?.id}
		{@const cost = Math.max(0, listing.price - computerTradeIn(computer))}
		<ActionRow
			title="{listing.name}{mine ? ' · Yours' : ''}"
			detail="{formatMoney(listing.price)}{computer && !mine ? ` · ${formatMoney(cost)} after trade-in` : ''} · {listing.specs}"
			highlight={mine}
		>
			{#if mine}
				<span class="text-xs text-[var(--text-muted)]">You own this</span>
			{:else if !openNow}
				<span class="text-xs text-[var(--text-muted)]">Closed</span>
			{:else if game.money < cost}
				<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
			{:else}
				<button onclick={() => buy(listing.id)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === `computer:${listing.id}` ? 'Buying…' : `Buy · ${BUY_COMPUTER_HOURS} hour`}
				</button>
			{/if}
			{#snippet below()}
				<p class="text-sm text-[var(--text-secondary)] mt-2">{listing.pitch}</p>
			{/snippet}
		</ActionRow>
	{/each}
{/if}

{#if atHome && computer}
	{#if ready}
		<ActionRow title="Your computer" detail="{computer.name} · gigs, hacking, Markets, Lens and more">
			<a href="/computer" class={PRIMARY_BUTTON}>Use computer</a>
		</ActionRow>
	{:else}
		<ActionRow title="Your computer" detail="{computer.name} · still in its box">
			<button onclick={setUp} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'computer-setup' ? 'Setting up…' : `Set up · ${durationLabel(SETUP_MINUTES)}`}
			</button>
		</ActionRow>
	{/if}
{/if}
