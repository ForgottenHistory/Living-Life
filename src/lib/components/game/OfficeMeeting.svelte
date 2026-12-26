<script lang="ts">
	import type { OfficeView } from '$lib/server/services/officeService';
	import { APPROACHES, getApproach, type Approach } from '$lib/game/office';

	/**
	 * The glass room (office.ts): three people, five rounds. One of them asks
	 * something, you pick how to answer (keys 1-5), and you can see how it goes
	 * down with each. Whoever's past the mark at the end votes for you.
	 */
	let {
		meeting,
		faces,
		waiting,
		onSay,
		onLean
	}: {
		meeting: NonNullable<NonNullable<OfficeView['day']>['meeting']>;
		/** Pictures of the people from the floor, by seat id. */
		faces: Record<string, string | null>;
		waiting: boolean;
		onSay: (approach: Approach) => void;
		onLean: (seatId: string) => void;
	} = $props();

	let asker = $derived(meeting.seats[meeting.asker]);

	function face(support: number): string {
		if (support >= meeting.voteAt) return '😃';
		if (support >= meeting.voteAt - 18) return '🙂';
		if (support >= 18) return '😐';
		return '😠';
	}

	function onKey(e: KeyboardEvent) {
		if (e.repeat || waiting) return;
		const approach = APPROACHES[Number(e.key) - 1];
		if (approach) onSay(approach.id);
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="flex items-baseline justify-between gap-4">
	<p class="text-xl font-semibold text-[var(--text-primary)]">The glass room</p>
	<p class="text-sm text-[var(--text-secondary)] tabular-nums">Round {meeting.round} of {meeting.rounds} · you need two of the three</p>
</div>

<div class="grid gap-3 sm:grid-cols-3 mt-4">
	{#each meeting.seats as seat, i (seat.id)}
		<div class="p-4 rounded-xl border bg-[var(--bg-primary)] flex flex-col {i === meeting.asker ? 'border-[var(--accent-primary)]' : 'border-[var(--border-primary)]'}">
			<div class="flex items-start justify-between gap-2">
				{#if faces[seat.id]}<img src={faces[seat.id]} alt="" class="w-11 h-11 rounded-full object-cover object-top flex-shrink-0" />{/if}
				<div class="min-w-0 mr-auto">
					<p class="font-semibold text-[var(--text-primary)]">{seat.name}</p>
					<p class="text-xs text-[var(--text-muted)]">{seat.role}</p>
				</div>
				<span class="text-3xl leading-none" aria-hidden="true">{face(seat.support)}</span>
			</div>
			<div
				class="relative mt-3 h-3 rounded-full bg-[var(--bg-tertiary)] overflow-hidden"
				role="meter"
				aria-label="{seat.name}: support"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={seat.support}
			>
				<div
					class="h-full rounded-full transition-[width] duration-500 {seat.support >= meeting.voteAt ? 'bg-[var(--success)]' : 'bg-[var(--accent-secondary)]'}"
					style="width: {seat.support}%"
				></div>
				<div class="absolute inset-y-0 w-0.5 bg-[var(--text-primary)]" style="left: {meeting.voteAt}%"></div>
			</div>
			<p class="min-h-5 mt-1 text-sm font-semibold tabular-nums {seat.last < 0 ? 'text-[var(--error)]' : 'text-[var(--success)]'}">
				{seat.last > 0 ? `+${seat.last}` : seat.last < 0 ? `−${-seat.last}` : ''}
			</p>
			<p class="text-xs text-[var(--text-secondary)]">
				{seat.known.loves ? `Likes ${getApproach(seat.known.loves).likes}. ` : ''}{seat.known.hates ? `Can't stand ${getApproach(seat.known.hates).likes}.` : ''}{!seat.known.loves && !seat.known.hates ? 'Hard to read.' : ''}
			</p>
			{#if seat.lean}
				<button
					type="button"
					onclick={() => onLean(seat.id)}
					disabled={waiting}
					title={seat.lean}
					class="mt-3 px-3 py-1.5 text-sm rounded-lg border border-[var(--warning)] text-[var(--warning)] hover:bg-[var(--warning)]/15 transition"
				>
					Mention what you know
				</button>
			{/if}
		</div>
	{/each}
</div>

<div class="mt-4 px-5 py-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-primary)] text-center" aria-live="polite">
	{#if meeting.said}
		<p class="text-sm text-[var(--text-secondary)]">{meeting.said}</p>
	{/if}
	<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] {meeting.said ? 'mt-3' : ''}">{asker?.name}</p>
	<p class="text-lg font-semibold text-[var(--text-primary)] mt-1">{meeting.ask}</p>
</div>

<div class="grid gap-3 sm:grid-cols-2 mt-4">
	{#each APPROACHES as a, i (a.id)}
		<button
			type="button"
			onclick={() => onSay(a.id)}
			disabled={waiting}
			class="px-4 py-3 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)] disabled:cursor-wait transition"
		>
			<span class="flex items-baseline justify-between gap-2">
				<span class="font-semibold text-[var(--text-primary)]"><span class="text-xs font-normal text-[var(--text-muted)] mr-1.5">{i + 1}</span>{a.label}</span>
				{#if meeting.lastApproach === a.id}<span class="text-xs text-[var(--warning)] whitespace-nowrap">Just said that</span>{/if}
			</span>
			<span class="block text-xs text-[var(--text-secondary)] mt-1">{a.blurb}</span>
		</button>
	{/each}
</div>
