<script lang="ts">
	import { LOCATIONS, LOCATION_KINDS, TRAVEL_HOURS, hoursLabel, isOpenAt, sceneImage, type LocationKindId } from '$lib/game/city';
	import { addHours } from '$lib/game/clock';

	/**
	 * Where to go: the city's places as a grid of picture cards, in sections by
	 * kind (`LOCATION_KINDS`), with chips to show one kind. Each picture is the
	 * place as you'd find it on arrival, greyed when it's closed by then. The
	 * city page's Go somewhere and an encounter's Go somewhere together.
	 * Same shell as SleepModal.
	 */
	let {
		show = $bindable(false),
		day,
		hour,
		locationId,
		title,
		intro,
		onGo
	}: {
		show: boolean;
		day: number;
		hour: number;
		/** Where you are now (left out of the grid) */
		locationId: string;
		title: string;
		/** A line under the title; the travel time follows it */
		intro?: string;
		onGo: (locationId: string) => void;
	} = $props();

	let arrivalHour = $derived(addHours(day, hour, TRAVEL_HOURS).hour);
	let elsewhere = $derived(LOCATIONS.filter((l) => l.id !== locationId));
	// Kinds with somewhere to go, in LOCATION_KINDS order
	let sections = $derived(
		LOCATION_KINDS.map((kind) => ({ ...kind, places: elsewhere.filter((l) => l.kind === kind.id) })).filter(
			(s) => s.places.length > 0
		)
	);

	/** The chip picked; null is All. Back to All each time it opens. */
	let kind = $state<LocationKindId | null>(null);
	$effect(() => {
		if (show) kind = null;
	});
	let shown = $derived(kind === null ? sections : sections.filter((s) => s.id === kind));

	function close() {
		show = false;
	}

	function go(id: string) {
		show = false;
		onGo(id);
	}
</script>

{#if show}
	<div
		class="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') close();
		}}
		role="dialog"
		aria-modal="true"
		aria-labelledby="travel-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col"
		>
			<h3 id="travel-title" class="text-xl font-bold text-[var(--text-primary)]">{title}</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				{#if intro}{intro}{' '}{/if}{TRAVEL_HOURS}
				{TRAVEL_HOURS === 1 ? 'hour' : 'hours'} to get anywhere.
			</p>

			<!-- All | one chip per kind -->
			<div class="flex flex-wrap gap-2 mt-4">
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

			<div class="mt-5 overflow-y-auto space-y-6 pr-1">
				{#each shown as section (section.id)}
					<section>
						<h4 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3">{section.label}</h4>
						<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
							{#each section.places as place (place.id)}
								{@const openOnArrival = isOpenAt(place, arrivalHour)}
								<button
									type="button"
									onclick={() => go(place.id)}
									disabled={!openOnArrival}
									title={place.description}
									class="text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden transition hover:border-[var(--accent-primary)] disabled:hover:border-[var(--border-primary)] disabled:cursor-not-allowed {openOnArrival
										? ''
										: 'opacity-50'}"
								>
									<img
										src={sceneImage(place, arrivalHour)}
										alt=""
										class="w-full aspect-video object-cover bg-[var(--bg-tertiary)]"
									/>
									<div class="p-3">
										<p class="font-semibold text-[var(--text-primary)] truncate">{place.name}</p>
										<p
											class="text-xs mt-1 tabular-nums {openOnArrival
												? 'text-[var(--text-muted)]'
												: 'text-[var(--warning)]'}"
										>
											{hoursLabel(place)}{openOnArrival ? '' : ' · Closed when you’d arrive'}
										</p>
									</div>
								</button>
							{/each}
						</div>
					</section>
				{/each}
			</div>

			<div class="flex justify-end mt-5">
				<button
					type="button"
					onclick={close}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition"
				>
					Cancel
				</button>
			</div>
		</div>
	</div>
{/if}
