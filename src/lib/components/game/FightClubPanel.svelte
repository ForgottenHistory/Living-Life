<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { Game } from '$lib/server/db/schema';
	import type { FightClubView, FightOutcome } from '$lib/server/services/fightService';
	import { durationLabel } from '$lib/game/clock';
	import { FIGHTS_LABEL, FIGHT_CLUB_ID, FIGHT_MINUTES, fightsOn } from '$lib/game/fightclub';
	import { formatMoney } from '$lib/game/money';
	import { STARVING_AT } from '$lib/game/needs';
	import ActionRow from './ActionRow.svelte';
	import FightClubCard from './FightClubCard.svelte';
	import FightModal from './FightModal.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * The fight club in the city page's Do here: who you fight next, a bet on
	 * yourself, and the ladder. Training there is TrainingPanel's. A fight
	 * you're in opens over the page, also after a reload.
	 */
	let { game, view }: { game: Game; view: FightClubView } = $props();

	const city = getCityActions();

	let bet = $state(0);
	// A bet is for the fight it was picked for
	let wager = $derived(view.next.bets.includes(bet) && bet <= game.money ? bet : 0);
	let blocked = $derived(
		!fightsOn(game.hour)
			? `Fights are on ${FIGHTS_LABEL}`
			: game.encounterConversationId !== null
				? "You're with someone"
				: view.clearedIn > 0
					? `Too hurt to fight for ${durationLabel(Math.ceil(view.clearedIn / 60) * 60)}`
					: game.hunger >= STARVING_AT
						? 'Too hungry to fight'
						: null
	);

	// Compared in words: how each of you measures up
	const STATS = [
		{ id: 'strength', label: 'Strength' },
		{ id: 'fitness', label: 'Fitness' },
		{ id: 'fighting', label: 'Fighting' }
	] as const;

	async function start() {
		await city.act('fight', `/api/games/${game.id}/fight/start`, { bet: wager });
	}

	async function done(result: { outcome: FightOutcome | null; passedOut: number | null }) {
		bet = 0;
		await invalidateAll();
		city.setNotice([result.outcome?.text, city.passedOutNotice(result)].filter(Boolean).join(' ') || null);
	}
</script>

{#if game.locationId === FIGHT_CLUB_ID}
	<h3 class={SECTION_HEADING}>Fights</h3>
	<ActionRow
		title="{view.champion ? 'Defend the title' : 'Next up'}: {view.next.name}"
		detail="{formatMoney(view.next.purse)} purse · {durationLabel(FIGHT_MINUTES)} · {FIGHTS_LABEL}"
		highlight={blocked === null}
	>
		{#if blocked}
			<span class="text-xs text-[var(--text-muted)]">{blocked}</span>
		{:else}
			<button onclick={start} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
				{city.busy() === 'fight' ? 'Wrapping up…' : 'Fight'}
			</button>
		{/if}
		{#snippet below()}
			<p class="text-sm text-[var(--text-secondary)] mt-2">{view.next.blurb}</p>
			<table class="w-full mt-3 text-sm tabular-nums">
				<thead>
					<tr class="text-xs text-[var(--text-muted)]">
						<th class="text-left font-normal">Level</th>
						<th class="text-right font-normal">You</th>
						<th class="text-right font-normal">Them</th>
					</tr>
				</thead>
				<tbody>
					{#each STATS as stat (stat.id)}
						{@const mine = view.build[stat.id]}
						{@const theirs = Math.round(view.next.build[stat.id] * 10) / 10}
						<tr>
							<td class="text-[var(--text-secondary)] pt-1">{stat.label}</td>
							<td class="text-right pt-1 {mine >= theirs ? 'text-[var(--success)]' : 'text-[var(--error)]'}">{mine}</td>
							<td class="text-right pt-1 text-[var(--text-primary)]">{theirs}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if !blocked}
				<p class="text-xs text-[var(--text-muted)] mt-4 tabular-nums">
					Bet on yourself · the book pays {view.next.odds.toFixed(2)} for each dollar
				</p>
				<div class="flex flex-wrap gap-2 mt-2">
					{#each [0, ...view.next.bets] as amount (amount)}
						<button
							onclick={() => (bet = amount)}
							disabled={amount > game.money}
							aria-pressed={wager === amount}
							class="{SECONDARY_BUTTON} {wager === amount ? '!border-[var(--accent-primary)]' : ''}"
						>
							{amount === 0 ? 'No bet' : formatMoney(amount)}
						</button>
					{/each}
				</div>
			{/if}
		{/snippet}
	</ActionRow>
	<div class="pt-3">
		<FightClubCard {view} />
	</div>

	{#if view.fight}
		{#key game.id}
			<FightModal gameId={game.id} fight={view.fight} onDone={done} />
		{/key}
	{/if}
{/if}
