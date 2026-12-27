<script lang="ts">
	import { LOCATION_KINDS, hoursLabel, isOpenAt, sceneImage, type Location, type LocationKindId } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';

	/**
	 * Places as a grid of picture cards, in sections by kind (`LOCATION_KINDS`),
	 * with chips to show one kind. Each picture is the place at `atHour`, greyed
	 * when it's closed then. TravelModal (the hour you'd arrive) and MeetupModal
	 * (the hour you'd meet).
	 */
	let {
		places,
		atHour,
		closedNote,
		selectedId = null,
		money = null,
		onPick
	}: {
		places: readonly Location[];
		atHour: number;
		/** After the hours on a card closed at `atHour`, e.g. "Closed when you'd arrive" */
		closedNote: string;
		/** Marked as picked */
		selectedId?: string | null;
		/** What you have on you: a private room you can't pay for is greyed. Null when it isn't paid now. */
		money?: number | null;
		onPick: (locationId: string) => void;
	} = $props();

	// Kinds with somewhere in them, in LOCATION_KINDS order
	let sections = $derived(
		LOCATION_KINDS.map((kind) => ({ ...kind, places: places.filter((l) => l.kind === kind.id) })).filter(
			(s) => s.places.length > 0
		)
	);

	/** The chip picked; null is All. Starts on All (the parent remounts it per opening). */
	let kind = $state<LocationKindId | null>(null);
	let shown = $derived(kind === null ? sections : sections.filter((s) => s.id === kind));
</script>

<!-- All | one chip per kind -->
<div class="flex flex-wrap gap-2">
	{#each [{ id: null, label: 'All' }, ...sections] as chip (chip.id ?? 'all')}
		<button
			type="button"
			onclick={() => (kind = chip.id as LocationKindId | null)}
			aria-pressed={kind === chip.id}
			class="px-3 py-1.5 rounded-full text-sm font-medium border transition {kind === chip.id
				? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
				: 'border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-secondary)]'}"
		>
			{chip.label}
		</button>
	{/each}
</div>

<div class="space-y-6 mt-5">
	{#each shown as section (section.id)}
		<section>
			<h4 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3">{section.label}</h4>
			<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
				{#each section.places as place (place.id)}
					{@const open = isOpenAt(place, atHour)}
					{@const affordable = money === null || money >= (place.roomPrice ?? 0)}
					<button
						type="button"
						onclick={() => onPick(place.id)}
						disabled={!open || !affordable}
						aria-pressed={selectedId === place.id}
						title={place.description}
						class="flex flex-col text-left rounded-xl border bg-[var(--bg-secondary)] overflow-hidden transition hover:border-[var(--accent-primary)] disabled:hover:border-[var(--border-primary)] disabled:cursor-not-allowed {selectedId ===
						place.id
							? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]'
							: 'border-[var(--border-primary)]'} {open && affordable ? '' : 'opacity-50'}"
					>
						{#if sceneImage(place, atHour)}
							<img src={sceneImage(place, atHour)} alt="" class="w-full aspect-video object-cover bg-[var(--bg-tertiary)]" />
						{:else}
							<!-- Someone's own place: no art (yet) -->
							<div class="w-full aspect-video bg-[var(--bg-tertiary)]"></div>
						{/if}
						<div class="p-3">
							<p class="font-semibold text-[var(--text-primary)] truncate">{place.name}</p>
							<p class="text-xs mt-1 tabular-nums {open ? 'text-[var(--text-muted)]' : 'text-[var(--warning)]'}">
								{place.ownerCharacterId !== undefined ? 'By invitation' : hoursLabel(place)}{open ? '' : ` · ${closedNote}`}
							</p>
							{#if place.roomPrice !== undefined}
								<p class="text-xs mt-1 tabular-nums {affordable ? 'text-[var(--text-muted)]' : 'text-[var(--warning)]'}">
									{formatMoney(place.roomPrice)} a room{affordable ? '' : " · You can't afford it"}
								</p>
							{/if}
						</div>
					</button>
				{/each}
			</div>
		</section>
	{/each}
</div>
