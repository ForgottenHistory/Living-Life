<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { ParcelView } from '$lib/server/services/undertowService';
	import type { UnderworldView } from '$lib/server/services/underworldService';
	import { getLocation } from '$lib/game/city';
	import { durationLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { PICKUP_MINUTES } from '$lib/game/undertow';
	import { CASE_MINUTES, FIXER_HOURS_LABEL, HEIST_LOCATION_ID, HEIST_MINUTES, HEIST_START_HOUR } from '$lib/game/underworld';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * The darker side in the city page's Do here: the fixer's jobs, the
	 * back-room card game and heist gear late at night in the bar and the club;
	 * casing and pulling the heist at the casino; parcels from the dark market.
	 */
	let { game, view, parcels }: { game: Game; view: UnderworldView; parcels: ParcelView[] } = $props();

	const city = getCityActions();

	let here = $derived(getLocation(game.locationId));
	let atCasino = $derived(game.locationId === HEIST_LOCATION_ID);
	let heist = $derived(view.heist?.state === 'planning' ? view.heist : null);

	const percent = (n: number) => `${Math.round(n * 100)}%`;

	function notice(result: { outcome?: string; passedOut?: number | null } | null, fallback: string) {
		if (!result) return;
		const passed = city.passedOutNotice(result);
		city.setNotice([result.outcome ?? fallback, passed].filter(Boolean).join(' '));
	}

	async function job(id: string, title: string) {
		const result = await city.passTime(`uw-job:${id}`, `${title}…`, here.name, `/api/games/${game.id}/underworld/job`, { body: { jobId: id } });
		notice(result, '');
	}

	async function cards(stake: number) {
		const result = await city.passTime(`uw-cards:${stake}`, 'Playing cards in the back room…', here.name, `/api/games/${game.id}/underworld/cards`, {
			body: { stake }
		});
		notice(result, '');
	}

	async function gear(tier: number, label: string, price: number) {
		if (!confirm(`Buy the ${label.toLowerCase()} for ${formatMoney(price)}?`)) return;
		const result = await city.act(`uw-gear:${tier}`, `/api/games/${game.id}/underworld/gear`, { tier });
		if (result) city.setNotice(`You have the ${label.toLowerCase()}.`);
	}

	async function casePlace() {
		const result = await city.passTime('uw-case', 'Casing the place…', here.name, `/api/games/${game.id}/underworld/case`);
		notice(result, 'You watched the floor and the cage, and memorised the staff door.');
	}

	async function parcel(id: number) {
		const result = await city.passTime(`uw-parcel:${id}`, 'Looking like you dropped something…', here.name, `/api/games/${game.id}/underworld/parcel`, { body: { orderId: id } });
		notice(result, '');
	}

	async function pull() {
		if (!confirm(`Pull the heist now? ${percent(heist?.chance ?? 0)} chance it works. If it doesn't, it's days inside.`)) return;
		const result = await city.passTime('uw-pull', 'The heist…', here.name, `/api/games/${game.id}/underworld/pull`);
		notice(result, '');
	}

	function nightLabel(nightDay: number): string {
		return `${nightDay === game.day ? 'tonight' : nightDay === game.day + 1 ? 'tomorrow night' : `${weekdayLabel(nightDay)} night`} from ${String(HEIST_START_HOUR).padStart(2, '0')}:00`;
	}
</script>

{#each parcels as p (p.id)}
	<ActionRow title="Your parcel: {p.name.toLowerCase()}" detail="{p.spot.charAt(0).toUpperCase() + p.spot.slice(1)} · {durationLabel(PICKUP_MINUTES)}" highlight>
		<button onclick={() => parcel(p.id)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>Pick it up</button>
	</ActionRow>
{/each}

{#if view.fixerHere}
	<h3 class={SECTION_HEADING}>The fixer</h3>
	{#if view.tooHot}
		<ActionRow title="The fixer won't look at you" detail="You're too hot right now · heat {Math.round(view.heat)} · lie low for a few days" />
	{:else}
		{#each view.jobs as j (j.id)}
			<ActionRow title={j.title} detail="{formatMoney(j.pay)} · {durationLabel(j.minutes)} · {percent(j.risk)} risk of getting caught">
				{#if j.locked}
					<span class="text-xs text-[var(--text-muted)]">After {j.afterJobs} jobs ({view.shadyJobs} done)</span>
				{:else}
					<button onclick={() => job(j.id, j.title)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
						{city.busy() === `uw-job:${j.id}` ? 'On it…' : 'Take it'}
					</button>
				{/if}
				{#snippet below()}
					<p class="text-sm text-[var(--text-secondary)] mt-2">{j.pitch}</p>
				{/snippet}
			</ActionRow>
		{/each}
	{/if}

	<ActionRow
		title="Back-room cards"
		detail="Even money · {percent(view.cards.win)} to take the pot · {percent(view.cards.raid)} raid risk · {durationLabel(view.cards.minutes)}"
	>
		{#snippet below()}
			<div class="flex flex-wrap gap-2 mt-3">
				{#each view.cards.stakes as stake (stake)}
					<button onclick={() => cards(stake)} disabled={city.busy() !== null || stake > game.money} class={SECONDARY_BUTTON}>
						{city.busy() === `uw-cards:${stake}` ? 'Dealing…' : formatMoney(stake)}
					</button>
				{/each}
			</div>
		{/snippet}
	</ActionRow>

	{#if heist}
		{#each view.gear as g (g.tier)}
			<ActionRow title="Heist gear: {g.label}" detail="{formatMoney(g.price)} · +{percent(g.bonus)} to the heist" highlight={heist.gear === g.tier}>
				{#if heist.gear >= g.tier}
					<span class="text-xs text-[var(--text-muted)]">{heist.gear === g.tier ? 'Yours' : 'You have better'}</span>
				{:else if game.money < g.price}
					<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
				{:else}
					<button onclick={() => gear(g.tier, g.label, g.price)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
						{city.busy() === `uw-gear:${g.tier}` ? 'Buying…' : 'Buy'}
					</button>
				{/if}
				{#snippet below()}
					<p class="text-sm text-[var(--text-secondary)] mt-2">{g.blurb}</p>
				{/snippet}
			</ActionRow>
		{/each}
	{/if}
{:else if view.shadyJobs === 0 && (game.locationId === 'bar' || game.locationId === 'club')}
	<ActionRow title="Someone in the corner booth" detail="Watches the room and talks to nobody · comes in {FIXER_HOURS_LABEL}" />
{/if}

{#if atCasino && heist}
	<h3 class={SECTION_HEADING}>The heist</h3>
	<ActionRow title="Case the place" detail="{durationLabel(CASE_MINUTES)} · cased {heist.casedTimes} {heist.casedTimes === 1 ? 'time' : 'times'} · at night">
		{#if heist.canCaseNow}
			<button onclick={casePlace} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
				{city.busy() === 'uw-case' ? 'Watching…' : 'Case it'}
			</button>
		{:else}
			<span class="text-xs text-[var(--text-muted)]">From 22:00, while it's open</span>
		{/if}
	</ActionRow>
	<ActionRow
		title="Pull the heist"
		detail={heist.nightDay === null
			? 'Plan a night first (the Reputation card)'
			: `Planned ${nightLabel(heist.nightDay)} · ${durationLabel(HEIST_MINUTES)} · ${percent(heist.chance)} chance`}
		highlight={heist.inWindow}
	>
		{#if !heist.inWindow}
			<span class="text-xs text-[var(--text-muted)]">Not tonight</span>
		{:else if heist.casedTimes === 0}
			<span class="text-xs text-[var(--text-muted)]">Case it first</span>
		{:else if heist.gear === 0}
			<span class="text-xs text-[var(--text-muted)]">Get gear first</span>
		{:else}
			<button onclick={pull} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'uw-pull' ? 'Going in…' : 'Go in'}
			</button>
		{/if}
	</ActionRow>
{/if}
