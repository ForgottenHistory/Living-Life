<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { UnderworldView } from '$lib/server/services/underworldService';
	import { weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { HEAT_MAX, HEIST_START_HOUR, gearFor } from '$lib/game/underworld';
	import { NEED_FILL, NEED_TEXT } from './tones';
	import HeistModal from './HeistModal.svelte';
	import { getCityActions } from './cityContext';

	/**
	 * Reputation in the city page's side column: standing and notoriety, your
	 * rival, and once you've gone that way, heat, your record and the heist.
	 */
	let { game, view }: { game: Game; view: UnderworldView } = $props();

	const city = getCityActions();
	let planning = $state(false);

	let shady = $derived(view.heat > 0 || view.record > 0 || view.shadyJobs > 0 || view.heist !== null);
	let heist = $derived(view.heist);

	async function plan(crew: number[], nightDay: number) {
		const result = await city.act('uw-plan', `/api/games/${game.id}/underworld/plan`, { crew, nightDay });
		if (result) {
			city.setNotice(
				`Heist planned for ${nightDay === game.day ? 'tonight' : `${weekdayLabel(nightDay)} night`}${crew.length > 0 ? `, with a crew of ${crew.length}` : ', alone'}. Be at the Gilded Ace from ${String(HEIST_START_HOUR).padStart(2, '0')}:00.`
			);
		}
	}

	function nightLabel(nightDay: number): string {
		return nightDay === game.day ? 'tonight' : nightDay === game.day + 1 ? 'tomorrow night' : `${weekdayLabel(nightDay)} night`;
	}
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Reputation</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		<div class="grid grid-cols-2 divide-x divide-[var(--border-primary)]">
			<div class="px-4 py-3" title="What respectable people think of you: your home, your rank, how you carry yourself">
				<p class="text-xs text-[var(--text-muted)]">Standing</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5">{view.standing.tier}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
					{view.standing.value}{view.standing.next ? ` · ${view.standing.next.label} at ${view.standing.next.min}` : ''}
				</p>
			</div>
			<div class="px-4 py-3" title="What the other kind of people know about you: jobs for the fixer, arrests, the casino">
				<p class="text-xs text-[var(--text-muted)]">Notoriety</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5">{view.notoriety.tier}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
					{view.notoriety.value}{view.notoriety.next ? ` · ${view.notoriety.next.label} at ${view.notoriety.next.min}` : ''}
				</p>
			</div>
		</div>

		{#if shady}
			<div class="px-4 py-3 border-t border-[var(--border-primary)]">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm text-[var(--text-primary)]">Heat <span class="text-xs {NEED_TEXT[view.heatTone]}">{view.heatLabel}</span></p>
					<p class="text-xs text-[var(--text-muted)] tabular-nums">
						{view.record === 0 ? 'No record' : `${view.record} ${view.record === 1 ? 'arrest' : 'arrests'} on record`} · {view.shadyJobs}
						{view.shadyJobs === 1 ? 'job' : 'jobs'}
					</p>
				</div>
				<div
					class="mt-1.5 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
					role="meter"
					aria-label="Heat"
					aria-valuemin={0}
					aria-valuemax={HEAT_MAX}
					aria-valuenow={Math.round(view.heat)}
				>
					<div class="h-full {NEED_FILL[view.heatTone]}" style="width: {(view.heat / HEAT_MAX) * 100}%"></div>
				</div>
			</div>
		{/if}

		{#if view.rival}
			<div class="px-4 py-3 border-t border-[var(--border-primary)]">
				<p class="text-xs text-[var(--text-muted)]">{view.rival.resolved ? 'Old rival' : 'Rival'}</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5">{view.rival.name ?? (view.rival.kind === 'promotion' ? 'A coworker' : 'Someone you met')}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5">
					{#if view.rival.resolved}
						You beat them: you {view.rival.how}.
					{:else if view.rival.kind === 'promotion'}
						Going for the same promotion{view.rival.place ? ` at ${view.rival.place}` : ''}. Get it first.
					{:else}
						Badmouthing you around town. Become respected (or feared) to shut them up.
					{/if}
				</p>
			</div>
		{/if}

		{#if heist}
			<div class="px-4 py-3 border-t border-[var(--border-primary)]">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm text-[var(--text-primary)]">The Gilded Ace job</p>
					{#if heist.state === 'planning'}
						<p class="text-xs text-[var(--text-muted)] tabular-nums">{Math.round(heist.chance * 100)}% chance</p>
					{/if}
				</div>
				{#if heist.state === 'done'}
					<p class="text-xs text-[var(--success)] mt-1">Pulled off{heist.take ? `: ${formatMoney(heist.take)} taken` : ''}.</p>
				{:else if heist.state === 'busted'}
					<p class="text-xs text-[var(--error)] mt-1">Busted.</p>
				{:else}
					<ul class="text-xs text-[var(--text-secondary)] mt-2 space-y-1">
						<li>{heist.casedTimes > 0 ? '✓' : '○'} Case the casino at night{heist.casedTimes > 1 ? ` (${heist.casedTimes} times)` : ''}</li>
						<li>{heist.gear > 0 ? '✓' : '○'} Gear from the fixer{heist.gear > 0 ? `: ${gearFor(heist.gear)?.label}` : ''}</li>
						<li>{heist.crew.length > 0 ? '✓' : '○'} Crew{heist.crew.length > 0 ? `: ${heist.crew.map((c) => c.name).join(', ')}` : ' (optional)'}</li>
						<li>{heist.nightDay !== null ? '✓' : '○'} The night{heist.nightDay !== null ? `: ${nightLabel(heist.nightDay)}, from ${String(HEIST_START_HOUR).padStart(2, '0')}:00` : ''}</li>
					</ul>
					<button
						onclick={() => (planning = true)}
						disabled={city.busy() !== null}
						class="mt-3 px-4 py-1.5 text-sm bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] disabled:opacity-50 transition"
					>
						{city.busy() === 'uw-plan' ? 'Planning…' : heist.nightDay !== null ? 'Change the plan…' : 'Plan…'}
					</button>
				{/if}
			</div>
		{/if}
	</div>
</section>

<HeistModal
	bind:show={planning}
	day={game.day}
	choices={view.crewChoices}
	crew={heist?.crew.map((c) => c.characterId) ?? []}
	nightDay={heist?.nightDay ?? null}
	onPlan={plan}
/>
