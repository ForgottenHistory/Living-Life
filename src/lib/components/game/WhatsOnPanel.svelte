<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation } from '$lib/game/city';
	import { hourLabel, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { newsEffect } from '$lib/game/news';
	import { upcomingEvents } from '$lib/game/events';
	import type { DramaItem } from '$lib/game/drama';

	/**
	 * The city page's side column: today's paper, what characters
	 * have been up to among themselves, what's on (each event's next time, on
	 * now first), and the latest "your week" recaps.
	 */
	let {
		game,
		headline,
		gossip,
		recaps
	}: {
		game: Game;
		headline: string;
		gossip: DramaItem[];
		recaps: { week: number; text: string }[];
	} = $props();

	/** How far ahead What's on looks: a week, so every event shows. */
	const DAYS_AHEAD = 7;

	let effect = $derived(newsEffect(game.id, game.day));
	// Each event once: on now, or its next time
	let upcoming = $derived(
		upcomingEvents(game.day, game.hour, DAYS_AHEAD).filter((u, i, all) => all.findIndex((o) => o.event.id === u.event.id) === i)
	);

	function when(day: number, start: number, end: number): string {
		const d = day === game.day ? 'Today' : day === game.day + 1 ? 'Tomorrow' : weekdayLabel(day);
		return `${d} ${hourLabel(start)}–${hourLabel(end % 24)}`;
	}
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Today's paper</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-4 py-3">
		<p class="text-sm text-[var(--text-primary)]">{headline}</p>
		{#if effect}
			<p class="text-xs text-[var(--warning)] mt-1">
				{effect === 'strike' ? 'Transit strike: slower travel without your own wheels' : effect === 'heatwave' ? 'Heatwave: you tire faster today' : 'Rainstorm: the park is deserted'}
			</p>
		{/if}
	</div>
</section>

{#if gossip.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Word around town</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each gossip as item (item.id)}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<p class="text-sm text-[var(--text-primary)]">{item.text}</p>
					<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
						{item.day === game.day ? 'Today' : item.day === game.day - 1 ? 'Yesterday' : weekdayLabel(item.day)} {timeLabel(item.hour, item.minute)}
					</p>
				</div>
			{/each}
		</div>
	</section>
{/if}

{#if upcoming.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">What's on</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each upcoming as item (`${item.event.id}:${item.day}`)}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 {item.live ? 'bg-[var(--bg-tertiary)]' : ''}">
					<div class="flex items-baseline justify-between gap-3">
						<p class="text-sm text-[var(--text-primary)] truncate">
							{item.event.name}
							<span class="text-[var(--text-muted)]">· {getLocation(item.event.locationId).name}</span>
						</p>
						{#if item.live}
							<span class="text-xs font-medium text-[var(--success)] flex-shrink-0">On now</span>
						{/if}
					</div>
					<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">{when(item.day, item.event.start, item.event.end)}</p>
				</div>
			{/each}
		</div>
	</section>
{/if}

{#if recaps.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Your week</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each recaps as recap, i (recap.week)}
				<details class="group border-b border-[var(--border-primary)] last:border-b-0" open={i === 0}>
					<summary class="px-4 py-2.5 cursor-pointer text-sm text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition">
						Week {recap.week}
					</summary>
					<p class="px-4 pb-3 text-sm text-[var(--text-secondary)] leading-relaxed">{recap.text}</p>
				</details>
			{/each}
		</div>
	</section>
{/if}
