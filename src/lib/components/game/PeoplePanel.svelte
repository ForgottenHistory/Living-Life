<script lang="ts">
	import type { PeopleView } from '$lib/server/services/peopleService';
	import { REGULAR_AFTER_VISITS } from '$lib/game/people';

	/**
	 * People from your routine (peopleService): your coworkers, this place's
	 * regular and whether you're one too. Names stay hidden for strangers
	 * (Anonymous strangers). In the city page's side column.
	 */
	let { view }: { view: PeopleView } = $props();
</script>

{#if view.coworkers.length > 0 || view.here}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Your people</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#if view.coworkers.length > 0}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<p class="text-sm text-[var(--text-primary)]">
						{view.coworkers.map((c) => c.name ?? 'someone you haven’t met').join(', ')}
					</p>
					<p class="text-xs text-[var(--text-muted)] mt-0.5">Coworkers at {view.jobPlace}: often around after a shift</p>
				</div>
			{/if}
			{#if view.here}
				{#if view.here.regular}
					<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
						<p class="text-sm text-[var(--text-primary)]">
							{view.here.regular.name ?? 'Someone'} is a regular here
						</p>
						<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
							Usually {view.here.regular.hours}{view.here.regular.inHours ? ' · around about now' : ''}
						</p>
					</div>
				{/if}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<p class="text-sm text-[var(--text-primary)]">
						{view.here.youAreRegular ? "You're a regular here" : `Been here ${view.here.visits} ${view.here.visits === 1 ? 'time' : 'times'}`}
					</p>
					{#if !view.here.youAreRegular}
						<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">A regular after {REGULAR_AFTER_VISITS}</p>
					{/if}
				</div>
			{/if}
		</div>
	</section>
{/if}
