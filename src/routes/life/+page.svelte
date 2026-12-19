<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { CHAPTER_EVERY_WEEKS } from '$lib/game/goals';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import { seasonLabel } from '$lib/game/seasons';

	/**
	 * Your story: the chapters the Content LLM has written of this life (at
	 * milestones and every few weeks), oldest first like a book, and every
	 * milestone you've reached.
	 */
	let { data }: { data: PageData } = $props();

	let game = $derived(data.game);
	let reached = $derived(data.goals.milestones.filter((m) => m.done).length);

	function stamp(day: number, hour: number, minute: number): string {
		return `${weekdayLabel(day)} (day ${day}), ${timeLabel(hour, minute)}`;
	}
</script>

<svelte:head>
	<title>Your story | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/life">
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title="Your story" subtitle="{game.cityName} · {seasonLabel(game.day)}" clock={game} money={game.money}>
			{#if data.goals.aspiration}
				<div>
					<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">{data.goals.aspiration.label}</p>
					<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">{reached} of {data.goals.milestones.length}</p>
				</div>
			{/if}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			<div class="max-w-6xl mx-auto grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
				<section>
					<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Chapters</h2>
					{#if data.chapters.length === 0}
						<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-5 py-4">
							<p class="text-sm text-[var(--text-secondary)]">
								No chapters yet. One is written each time you reach a milestone, and every {CHAPTER_EVERY_WEEKS} weeks.
							</p>
						</div>
					{:else}
						<div class="space-y-5">
							{#each data.chapters as chapter, i (chapter.id)}
								<article class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] px-5 py-4">
									<p class="text-xs text-[var(--text-muted)] tabular-nums">Chapter {i + 1} · {stamp(chapter.day, chapter.hour, chapter.minute)}</p>
									<h3 class="text-lg font-semibold text-[var(--text-primary)] mt-1">{chapter.title}</h3>
									{#each chapter.text.split(/\n\s*\n/) as paragraph, p (p)}
										<p class="text-sm text-[var(--text-secondary)] leading-relaxed mt-3">{paragraph}</p>
									{/each}
								</article>
							{/each}
						</div>
					{/if}
				</section>

				<section>
					<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Milestones reached</h2>
					<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
						{#each data.milestones as m (m.key)}
							<div class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0">
								<div class="flex items-baseline justify-between gap-3">
									<p class="text-sm text-[var(--text-primary)]"><span class="text-[var(--success)]" aria-hidden="true">✓</span> {m.label}</p>
									<p class="text-xs text-[var(--text-muted)]">{m.aspiration}</p>
								</div>
								<p class="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">{m.description} · day {m.day}</p>
							</div>
						{:else}
							<p class="px-4 py-3 text-sm text-[var(--text-secondary)]">
								{data.goals.aspiration ? 'None yet.' : 'Pick a life goal on the city page to start working toward milestones.'}
							</p>
						{/each}
					</div>
				</section>
			</div>
		</div>
	</div>
</MainLayout>
