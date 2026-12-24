<script lang="ts">
	import type { FightClubView } from '$lib/server/services/fightService';
	import { durationLabel } from '$lib/game/clock';
	import { BRUISES_MAX, LADDER, bruisesLevel } from '$lib/game/fightclub';
	import { formatMoney } from '$lib/game/money';
	import { NEED_FILL, NEED_TEXT } from './tones';

	/**
	 * The fight club's chalkboard: where you stand, your record, how bruised
	 * you are and the ladder, champion at the top. In the phone, and at the club.
	 */
	let { view }: { view: FightClubView } = $props();

	let hurt = $derived(bruisesLevel(view.bruises));

	// Champion first. With the title you're on top of everyone; before that,
	// your line sits just above the last one you beat, who's a place further down.
	let ladder = $derived(LADDER.map((fighter, index) => ({ fighter, index })).reverse());
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">The ladder</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		<div class="grid grid-cols-2 divide-x divide-[var(--border-primary)]">
			<div class="px-4 py-3">
				<p class="text-xs text-[var(--text-muted)]">Your rank</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5">{view.rank}</p>
				{#if view.champion && view.defences > 0}
					<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">{view.defences} {view.defences === 1 ? 'defence' : 'defences'}</p>
				{/if}
			</div>
			<div class="px-4 py-3">
				<p class="text-xs text-[var(--text-muted)]">Record</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5 tabular-nums">{view.wins} won, {view.losses} lost</p>
			</div>
		</div>

		{#if view.bruises >= 1}
			<div class="px-4 py-3 border-t border-[var(--border-primary)]">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm text-[var(--text-primary)]">Bruises <span class="text-xs {NEED_TEXT[hurt.tone]}">{hurt.label}</span></p>
					<p class="text-xs text-[var(--text-muted)] tabular-nums">
						{view.clearedIn > 0 ? `Fit to fight in ${durationLabel(Math.ceil(view.clearedIn / 60) * 60)}` : 'Fit to fight'}
					</p>
				</div>
				<div
					class="mt-1.5 h-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
					role="meter"
					aria-label="Bruises"
					aria-valuemin={0}
					aria-valuemax={BRUISES_MAX}
					aria-valuenow={Math.round(view.bruises)}
				>
					<div class="h-full {NEED_FILL[hurt.tone]}" style="width: {(view.bruises / BRUISES_MAX) * 100}%"></div>
				</div>
			</div>
		{/if}

		<ol class="border-t border-[var(--border-primary)]">
			{#if view.champion}
				{@render you()}
			{/if}
			{#each ladder as { fighter, index } (fighter.id)}
				{#if !view.champion && view.rung > 0 && index === view.rung - 1}
					{@render you()}
				{/if}
				{@const beaten = index < view.rung}
				{@const next = view.next.id === fighter.id}
				<li class="flex items-baseline gap-3 px-4 py-2 border-b border-[var(--border-primary)] last:border-b-0 text-sm" title={fighter.blurb}>
					<span class="w-7 flex-shrink-0 text-xs text-[var(--text-muted)] tabular-nums">#{LADDER.length - index + (beaten ? 1 : 0)}</span>
					<span class="min-w-0 flex-1 truncate {beaten && !next ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-primary)]'}">{fighter.name}</span>
					<span class="flex-shrink-0 text-xs tabular-nums {next ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}">
						{next ? 'Next' : beaten ? 'Beaten' : formatMoney(fighter.purse)}
					</span>
				</li>
			{/each}
		</ol>
	</div>
</section>

{#snippet you()}
	<li class="flex items-baseline gap-3 px-4 py-2 border-b border-[var(--border-primary)] bg-[var(--bg-tertiary)] text-sm font-semibold text-[var(--text-primary)]">
		<span class="w-7 flex-shrink-0" aria-hidden="true">›</span>
		<span class="flex-1">You</span>
		<span class="text-xs">{view.rank}</span>
	</li>
{/snippet}
