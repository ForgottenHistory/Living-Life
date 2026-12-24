<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { upcomingHolidays } from '$lib/game/holidays';
	import { weekdayLabel } from '$lib/game/clock';

	/** The phone's Calendar: the year's holidays, the next one first. */
	let { game }: { game: Game } = $props();

	let holidays = $derived(upcomingHolidays(game.day));
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Holidays</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		{#each holidays as item (item.holiday.id)}
			<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 {item.inDays === 0 ? 'bg-[var(--bg-tertiary)]' : ''}">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm text-[var(--text-primary)]">{item.holiday.name}</p>
					<p class="text-xs tabular-nums flex-shrink-0 {item.inDays === 0 ? 'font-medium text-[var(--success)]' : 'text-[var(--text-muted)]'}">
						{item.inDays === 0 ? 'Today' : item.inDays === 1 ? 'Tomorrow' : `In ${item.inDays} days`}
					</p>
				</div>
				<p class="text-xs text-[var(--text-secondary)] mt-0.5">{item.holiday.blurb}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">{weekdayLabel(item.day)} · Day {item.day}</p>
			</div>
		{/each}
	</div>
</section>
