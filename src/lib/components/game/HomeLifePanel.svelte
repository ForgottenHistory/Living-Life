<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { getHome } from '$lib/game/homes';
	import { PARTY_HOURS, ROOMMATE_RENT_SHARE, canHost, hasSpareRoom, partyCost, partyTime } from '$lib/game/homeLife';
	import ActionRow from './ActionRow.svelte';
	import PartyModal from './PartyModal.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Home life, in the city page's Do here while you're at home: your roommate
	 * (or who you could ask to move in) and throwing a party. Asking someone to
	 * move out works from anywhere.
	 */
	let {
		game,
		homeLife
	}: {
		game: Game;
		homeLife: {
			roommate: { characterId: number; name: string; sinceDay: number | null; share: number } | null;
			candidates: { characterId: number; name: string }[];
			guests: { characterId: number; name: string; image: string | null }[];
			lastParty: { day: number; guests: number } | null;
		};
	} = $props();

	const city = getCityActions();

	let home = $derived(getHome(game.homeId));
	let atHome = $derived(!!home && game.locationId === home.id);
	let showParty = $state(false);

	async function invite(characterId: number, name: string) {
		if (!confirm(`Ask ${name} to move in? They'd pay ${Math.round(ROOMMATE_RENT_SHARE * 100)}% of the rent.`)) return;
		const result = await city.act(`roommate:${characterId}`, `/api/games/${game.id}/roommate/invite`, { characterId });
		if (result) city.setNotice(`${name} is moving in.`);
	}

	async function moveOut(name: string) {
		if (!confirm(`Ask ${name} to move out?`)) return;
		const result = await city.act('roommate-leave', `/api/games/${game.id}/roommate/leave`);
		if (result) city.setNotice(`${name} moved out.`);
	}

	async function party(guestIds: number[]) {
		const result = await city.passTime('party', 'Throwing a party…', home?.name ?? 'Home', `/api/games/${game.id}/party`, {
			body: { guestIds }
		});
		if (!result) return;
		city.setNotice(
			city.passedOutNotice(result) ??
				`The party's over. ${formatMoney(result.cost)} on drinks.${result.stayed ? ` ${result.stayed} stayed behind.` : ''}`
		);
	}
</script>

{#if homeLife.roommate || atHome}
	<h3 class={SECTION_HEADING}>Home life</h3>
{/if}

{#if homeLife.roommate}
	{@const mate = homeLife.roommate}
	<ActionRow
		title="Roommate · {mate.name}"
		detail="Pays {formatMoney(mate.share)} of the rent{mate.sinceDay !== null ? ` · since ${weekdayLabel(mate.sinceDay)} (day ${mate.sinceDay})` : ''}"
	>
		<button onclick={() => moveOut(mate.name)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>Ask to move out</button>
	</ActionRow>
{:else if atHome && home}
	<ActionRow
		title="Get a roommate"
		detail={hasSpareRoom(home.id)
			? `Someone you're friends with, on the sofa bed: they pay ${Math.round(ROOMMATE_RENT_SHARE * 100)}% of the rent and are often in`
			: `The ${home.name} has no room for two`}
	>
		{#if hasSpareRoom(home.id) && homeLife.candidates.length === 0}
			<span class="text-xs text-[var(--text-muted)]">Nobody close enough yet</span>
		{/if}
		{#snippet below()}
			{#if hasSpareRoom(home.id) && homeLife.candidates.length > 0}
				<div class="flex flex-wrap gap-2 mt-3">
					{#each homeLife.candidates as person (person.characterId)}
						<button onclick={() => invite(person.characterId, person.name)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
							{city.busy() === `roommate:${person.characterId}` ? 'Asking…' : `Ask ${person.name}`}
						</button>
					{/each}
				</div>
			{/if}
		{/snippet}
	</ActionRow>
{/if}

{#if atHome && home}
	<ActionRow
		title="Throw a party"
		detail={canHost(home.id)
			? `${PARTY_HOURS} hours · drinks from ${formatMoney(partyCost(1))}${homeLife.lastParty ? ` · last one ${weekdayLabel(homeLife.lastParty.day)} (day ${homeLife.lastParty.day}), ${homeLife.lastParty.guests} ${homeLife.lastParty.guests === 1 ? 'guest' : 'guests'}` : ''}`
			: `The ${home.name} is too small. The Riverside Loft or bigger has room.`}
	>
		{#if canHost(home.id)}
			{#if !partyTime(game.hour)}
				<span class="text-xs text-[var(--text-muted)]">Evenings and nights</span>
			{:else if homeLife.guests.length === 0}
				<span class="text-xs text-[var(--text-muted)]">Nobody to invite</span>
			{:else}
				<button onclick={() => (showParty = true)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === 'party' ? 'Partying…' : 'Invite people…'}
				</button>
			{/if}
		{/if}
	</ActionRow>
	<PartyModal bind:show={showParty} homeName={home.name} money={game.money} guests={homeLife.guests} onThrow={party} />
{/if}
