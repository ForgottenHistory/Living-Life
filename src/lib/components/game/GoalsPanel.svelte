<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { ASPIRATIONS } from '$lib/game/goals';
	import { daysUntilNextSeason, seasonLabel, seasonOf } from '$lib/game/seasons';
	import { SECONDARY_BUTTON } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * The city page's side column: the season, and what you're living for:
	 * your aspiration's milestones (✓ reached, ○ not yet, with a bar where
	 * there's a number to reach), a way to choose or change it, and a link to
	 * your story.
	 */
	let {
		game,
		goals
	}: {
		game: Game;
		goals: {
			aspiration: { id: string; label: string; pitch: string } | null;
			milestones: { key: string; label: string; description: string; done: boolean; progress?: { current: number; target: number } }[];
			complete: boolean;
			chapters: number;
		};
	} = $props();

	const city = getCityActions();

	let season = $derived(seasonOf(game.day));
	let until = $derived(daysUntilNextSeason(game.day));
	let choosing = $state(false);
	let reached = $derived(goals.milestones.filter((m) => m.done).length);

	async function choose(id: string) {
		const label = ASPIRATIONS.find((a) => a.id === id)?.label ?? id;
		const result = await city.act(`aspiration:${id}`, `/api/games/${game.id}/aspiration`, { aspirationId: id });
		if (result) {
			choosing = false;
			city.setNotice(`Your life goal: ${label}.`);
		}
	}
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Season</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-4 py-3">
		<div class="flex items-baseline justify-between gap-3">
			<p class="text-sm text-[var(--text-primary)]">{seasonLabel(game.day)}</p>
			<p class="text-xs text-[var(--text-muted)] tabular-nums">Year {season.year} · {until} {until === 1 ? 'day' : 'days'} left</p>
		</div>
		<p class="text-xs text-[var(--text-secondary)] mt-1">{season.season.line}</p>
		{#if season.season.effect}
			<p class="text-xs text-[var(--warning)] mt-1">{season.season.effect}</p>
		{/if}
	</div>
</section>

<section>
	<div class="flex items-baseline justify-between gap-3 mb-4">
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Life goal</h2>
		<a href="/life" class="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition">
			Your story{goals.chapters > 0 ? ` · ${goals.chapters} ${goals.chapters === 1 ? 'chapter' : 'chapters'}` : ''} &rarr;
		</a>
	</div>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		{#if goals.aspiration && !choosing}
			<div class="px-4 py-3 border-b border-[var(--border-primary)]">
				<div class="flex items-baseline justify-between gap-3">
					<p class="text-sm font-semibold text-[var(--text-primary)]">{goals.aspiration.label}</p>
					<p class="text-xs tabular-nums {goals.complete ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}">
						{goals.complete ? 'Complete' : `${reached} of ${goals.milestones.length}`}
					</p>
				</div>
				<p class="text-xs text-[var(--text-secondary)] mt-1">{goals.aspiration.pitch}</p>
			</div>
			{#each goals.milestones as m (m.key)}
				{@const percent = m.progress ? Math.round((m.progress.current / m.progress.target) * 100) : 0}
				<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
					<div class="flex items-baseline gap-2">
						<span class="text-xs w-3 flex-shrink-0 {m.done ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}" aria-hidden="true">{m.done ? '✓' : '○'}</span>
						<div class="min-w-0 flex-1">
							<p class="text-sm {m.done ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}">{m.label}</p>
							<p class="text-xs text-[var(--text-muted)] mt-0.5">{m.description}</p>
							{#if !m.done && m.progress}
								<div class="flex items-center gap-2 mt-1.5">
									<div
										class="h-1 flex-1 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
										role="meter"
										aria-label="{m.label} progress"
										aria-valuemin={0}
										aria-valuemax={100}
										aria-valuenow={percent}
									>
										<div class="h-full rounded-full bg-[var(--accent-primary)]" style="width: {percent}%"></div>
									</div>
									<span class="text-xs text-[var(--text-muted)] tabular-nums">{m.progress.current.toLocaleString('en-US')}/{m.progress.target.toLocaleString('en-US')}</span>
								</div>
							{/if}
						</div>
					</div>
				</div>
			{/each}
			<div class="px-4 py-2.5">
				<button type="button" onclick={() => (choosing = true)} class="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition">
					Change goal
				</button>
			</div>
		{:else}
			<div class="px-4 py-3 space-y-2">
				<p class="text-xs text-[var(--text-secondary)]">
					{goals.aspiration ? 'Milestones you have reached stay reached.' : 'What are you living for? Pick a goal and its milestones show here.'}
				</p>
				{#each ASPIRATIONS as option (option.id)}
					<button
						type="button"
						onclick={() => choose(option.id)}
						disabled={city.busy() !== null || option.id === goals.aspiration?.id}
						class="w-full text-left px-3 py-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)] disabled:opacity-50 disabled:hover:border-[var(--border-primary)] transition"
					>
						<span class="block text-sm font-medium text-[var(--text-primary)]">{option.label}</span>
						<span class="block text-xs text-[var(--text-muted)] mt-0.5">{option.pitch}</span>
					</button>
				{/each}
				{#if goals.aspiration}
					<button type="button" onclick={() => (choosing = false)} class={SECONDARY_BUTTON}>Cancel</button>
				{/if}
			</div>
		{/if}
	</div>
</section>
