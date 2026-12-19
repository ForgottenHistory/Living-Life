<script lang="ts">
	import { timeLabel, weekdayLabel } from '$lib/game/clock';

	/**
	 * Lately: the life's feed (life_events, newest first): rent taken, a new
	 * home, a level up, a promotion, what happened in the city. Beside
	 * Remembered on the city page.
	 */
	let {
		events,
		day
	}: {
		events: { id: number; day: number; hour: number; minute: number; text: string; tone: 'good' | 'bad' | 'neutral' }[];
		/** Today, so today's lines read "Today" */
		day: number;
	} = $props();

	const TONE: Record<'good' | 'bad' | 'neutral', string> = {
		good: 'bg-[var(--success)]',
		bad: 'bg-[var(--error)]',
		neutral: 'bg-[var(--text-muted)]'
	};

	function when(e: { day: number; hour: number; minute: number }): string {
		const d = e.day === day ? 'Today' : e.day === day - 1 ? 'Yesterday' : weekdayLabel(e.day);
		return `${d} ${timeLabel(e.hour, e.minute)}`;
	}
</script>

{#if events.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Lately</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each events as event (event.id)}
				<div class="flex items-start gap-3 px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<span class="mt-1.5 w-2 h-2 rounded-full flex-shrink-0 {TONE[event.tone]}"></span>
					<div class="min-w-0">
						<p class="text-sm text-[var(--text-primary)]">{event.text}</p>
						<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">{when(event)}</p>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}
