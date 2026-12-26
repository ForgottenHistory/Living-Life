<script lang="ts">
	import type { OfficeView } from '$lib/server/services/officeService';
	import { getApproach, teamWord } from '$lib/game/office';
	import { weekdayLabel } from '$lib/game/clock';

	/**
	 * What you know about the office: the project you're on, how the floor
	 * feels about you, and everybody there with what you've learned of them. In
	 * the phone's Career app, and beside your desk while you work.
	 */
	let { view, day }: { view: OfficeView; day: number } = $props();

	let due = $derived.by(() => {
		const d = view.project?.dueDay ?? day;
		return d <= day ? 'today' : d === day + 1 ? 'tomorrow' : `on ${weekdayLabel(d)}`;
	});
	const taste = (known: OfficeView['staff'][number]['known']) =>
		[known.loves ? `Likes ${getApproach(known.loves).likes}.` : '', known.hates ? `Can't stand ${getApproach(known.hates).likes}.` : ''].filter(Boolean).join(' ');
</script>

<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] divide-y divide-[var(--border-primary)] overflow-hidden">
	{#if view.project}
		<div class="px-4 py-3">
			<div class="flex items-baseline justify-between gap-3">
				<p class="font-semibold text-[var(--text-primary)]">{view.project.name}</p>
				<p class="text-xs whitespace-nowrap {view.project.dueDay <= day ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'}">Due {due}</p>
			</div>
			<p class="text-xs text-[var(--text-secondary)] mt-1">{view.project.brief}</p>
			<div class="flex items-baseline justify-between text-xs text-[var(--text-muted)] mt-2 tabular-nums"><span>For {view.project.client}</span><span>{view.project.prepared}% ready</span></div>
			<div class="mt-1 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
				<div class="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-500" style="width: {view.project.prepared}%"></div>
			</div>
			{#if taste(view.project.known)}
				<p class="text-xs text-[var(--text-primary)] mt-2">{taste(view.project.known)}</p>
			{/if}
		</div>
	{/if}
	<div class="px-4 py-3 flex items-baseline justify-between gap-3 text-sm">
		<span class="text-[var(--text-primary)]">{teamWord(view.team)} on the floor</span>
		<span class="text-xs text-[var(--text-muted)] tabular-nums">{view.landed} landed, {view.lost} lost</span>
	</div>
	{#if view.tip}
		<p class="px-4 py-3 text-xs text-[var(--text-secondary)]"><span class="text-[var(--text-muted)]">Overheard:</span> {view.tip}</p>
	{/if}
	<ul>
		{#each view.staff as s (s.id)}
			<li class="px-4 py-2.5 border-b border-[var(--border-primary)] last:border-b-0 flex gap-3">
				{#if s.image}<img src={s.image} alt="" class="w-9 h-9 rounded-full object-cover object-top flex-shrink-0" />{/if}
				<div class="min-w-0">
				<p class="text-sm text-[var(--text-primary)]">{s.name} <span class="text-xs text-[var(--text-muted)]">{s.role}</span></p>
				<p class="text-xs mt-0.5 {taste(s.known) ? 'text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'}">{taste(s.known) || s.blurb}</p>
				{#each s.finds as find (find)}
					<p class="text-xs text-[var(--warning)] mt-1">{find}</p>
				{/each}
				</div>
			</li>
		{/each}
	</ul>
</div>
