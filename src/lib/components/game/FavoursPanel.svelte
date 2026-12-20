<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { FavourView } from '$lib/server/services/peopleService';
	import { getLocation } from '$lib/game/city';
	import { MINUTES_PER_HOUR } from '$lib/game/clock';
	import { MOVE_HOURS, MOVE_WINDOW_HOURS, absoluteMinutes } from '$lib/game/people';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Favours in the city page's Do here: helping someone move, when you're at
	 * the place from the hour they asked for. They ask, and you answer, in
	 * their text thread (peopleService).
	 */
	let { game, favours }: { game: Game; favours: FavourView[] } = $props();

	const city = getCityActions();

	/** Can you help them move right now: at the place, from the hour, before they give up. */
	function canDo(f: FavourView): boolean {
		if (f.kind !== 'move' || f.locationId !== game.locationId || f.day === null || f.hour === null) return false;
		const start = absoluteMinutes({ day: f.day, hour: f.hour, minute: 0 });
		const now = absoluteMinutes(game);
		return now >= start && now < start + MOVE_WINDOW_HOURS * MINUTES_PER_HOUR;
	}

	let here = $derived(favours.filter(canDo));

	async function help(f: FavourView) {
		const result = await city.passTime(`favour:${f.id}`, `Carrying boxes for ${f.name}…`, getLocation(game.locationId).name, `/api/games/${game.id}/favours/do`, {
			body: { favourId: f.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You helped ${f.name} move. They owe you one.`);
	}
</script>

{#if here.length > 0}
	<h3 class={SECTION_HEADING}>Favours</h3>
	{#each here as f (f.id)}
		<ActionRow title="Help {f.name} move" detail="{MOVE_HOURS} hours of carrying boxes">
			<button onclick={() => help(f)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === `favour:${f.id}` ? 'Helping…' : `Help · ${MOVE_HOURS} hours`}
			</button>
		</ActionRow>
	{/each}
{/if}
