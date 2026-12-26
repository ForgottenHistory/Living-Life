<script lang="ts">
	import type { PeopleView, PersonView } from '$lib/server/services/peopleService';
	import { weekdayLabel } from '$lib/game/clock';
	import { isFriendly } from '$lib/game/drama';
	import { REGULAR_AFTER_VISITS, relationshipLevel } from '$lib/game/people';

	/**
	 * The phone's People app (peopleService): everyone you've met or work with,
	 * each opening to what you've found out about them, then this place's
	 * regular and whether you're one too. Names stay hidden for strangers
	 * (Anonymous strangers).
	 */
	let {
		view,
		memories,
		day
	}: {
		view: PeopleView;
		/** The life's memories (Memories app), for what you've talked about. */
		memories: { key: string; characterId: number; heading: string; summary: string }[];
		/** Today, so the last time you met can read "today" */
		day: number;
	} = $props();

	const HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4';
	const LIST = 'rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden';
	const LABEL = 'text-xs text-[var(--text-muted)]';

	// One person open at a time, by their place in the list (strangers have no id)
	const keyOf = (person: PersonView, i: number) => (person.characterId !== null ? `${person.characterId}` : `stranger:${i}`);
	let openKey = $state<string | null>(null);

	/** The line under their name: how close you are, and how you know them. */
	function summary(person: PersonView): string {
		const work = person.work.find((w) => !w.former);
		return [
			person.relationship !== null ? relationshipLevel(person.relationship).label : null,
			work ? `Works with you at ${work.place}` : person.met
		]
			.filter(Boolean)
			.join(' · ');
	}

	function when(d: number): string {
		return d === day ? 'today' : d === day - 1 ? 'yesterday' : `${weekdayLabel(d)} (day ${d})`;
	}

	function rivalLine(rival: NonNullable<PersonView['rival']>): string {
		if (rival.how) return `You beat them: you ${rival.how}.`;
		if (rival.kind === 'promotion') return `Going for the same promotion${rival.place ? ` at ${rival.place}` : ''}.`;
		return 'Badmouthing you around town.';
	}
</script>

{#if view.everyone.length > 0}
	<section>
		<h2 class={HEADING}>Everyone you know</h2>
		<div class={LIST}>
			{#each view.everyone as person, i (keyOf(person, i))}
				{@const key = keyOf(person, i)}
				{@const talks = memories.filter((m) => m.characterId === person.characterId)}
				<div class="border-b border-[var(--border-primary)] last:border-b-0">
					<button
						type="button"
						onclick={() => (openKey = openKey === key ? null : key)}
						aria-expanded={openKey === key}
						class="w-full text-left flex items-center gap-3 px-3 py-2.5 hover:bg-[var(--bg-tertiary)] transition"
					>
						{#if person.image}
							<img src={person.image} alt="" class="w-11 h-11 rounded-full object-cover object-top flex-shrink-0" />
						{:else}
							<div class="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-bold flex-shrink-0">
								{person.name?.charAt(0).toUpperCase() ?? '?'}
							</div>
						{/if}
						<div class="min-w-0 flex-1">
							<p class="text-sm font-semibold text-[var(--text-primary)] truncate">
								{person.name ?? 'Someone you haven’t met'}
								{#if person.rival && !person.rival.how}
									<span class="ml-1 text-[0.65rem] font-normal uppercase tracking-wider text-[var(--error)]">Rival</span>
								{/if}
							</p>
							<p class="text-xs text-[var(--text-muted)] mt-0.5 truncate">{summary(person)}</p>
						</div>
						<span class="text-[var(--text-muted)] text-xs flex-shrink-0 transition-transform {openKey === key ? 'rotate-90' : ''}">›</span>
					</button>

					{#if openKey === key}
						<div class="px-4 pt-1 pb-4 space-y-3 text-sm text-[var(--text-secondary)]">
							{#if person.met || person.lastSeen}
								<div>
									<p class={LABEL}>How you know them</p>
									{#if person.met}<p class="mt-0.5">{person.met}</p>{/if}
									{#if person.lastSeen}<p class="mt-0.5">Last ran into them {when(person.lastSeen.day)} at {person.lastSeen.place}</p>{/if}
								</div>
							{/if}
							{#if person.work.length > 0 || person.regularAt.length > 0}
								<div>
									<p class={LABEL}>Where to find them</p>
									{#each person.work as work, w (w)}
										<p class="mt-0.5">{work.former ? `Used to work with you at ${work.place}` : `Works at ${work.place}, often around after a shift`}</p>
									{/each}
									{#each person.regularAt as spot, s (s)}
										<p class="mt-0.5 tabular-nums">A regular at {spot.place}, usually {spot.hours}</p>
									{/each}
								</div>
							{/if}
							{#if person.rival}
								<div>
									<p class={LABEL}>{person.rival.how ? 'Old rival' : 'Your rival'}</p>
									<p class="mt-0.5">{rivalLine(person.rival)}</p>
									{#if person.rival.latest && !person.rival.how}<p class="mt-0.5 text-xs text-[var(--text-muted)]">{person.rival.latest}</p>{/if}
								</div>
							{/if}
							{#each [{ label: 'Friends with', ties: person.ties.filter((t) => isFriendly(t.level.id)) }, { label: "Doesn't get along with", ties: person.ties.filter((t) => !isFriendly(t.level.id)) }] as circle (circle.label)}
								{#if circle.ties.length > 0}
									<div>
										<p class={LABEL}>{circle.label}</p>
										{#each circle.ties as tie, t (t)}
											<p class="mt-0.5"><span class="text-[var(--text-primary)]">{tie.name}</span> · {tie.level.label}</p>
											{#if tie.latest}<p class="text-xs text-[var(--text-muted)]">{tie.latest}</p>{/if}
										{/each}
									</div>
								{/if}
							{/each}
							{#if person.secrets.length > 0}
								<div>
									<p class={LABEL}>Secrets you've read</p>
									{#each person.secrets as secret, s (s)}
										<p class="mt-0.5">{secret}</p>
									{/each}
								</div>
							{/if}
							{#if talks.length > 0}
								<div>
									<p class={LABEL}>What you've talked about</p>
									{#each talks as talk (talk.key)}
										<details class="mt-1">
											<summary class="cursor-pointer hover:text-[var(--text-primary)] transition">{talk.heading}</summary>
											<p class="mt-1 leading-relaxed">{talk.summary}</p>
										</details>
									{/each}
								</div>
							{/if}
							{#if person.relationship !== null}
								<a href="/phone/{person.characterId}" class="inline-block text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition">Open your texts →</a>
							{/if}
						</div>
					{/if}
				</div>
			{/each}
		</div>
	</section>
{/if}

{#if view.here}
	<section>
		<h2 class={HEADING}>Around here</h2>
		<div class={LIST}>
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
		</div>
	</section>
{/if}
