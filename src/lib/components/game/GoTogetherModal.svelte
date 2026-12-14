<script lang="ts">
	import { TRAVEL_HOURS, LOCATIONS, hoursLabel, isOpenAt, sceneImage } from '$lib/game/city';
	import { addHours } from '$lib/game/clock';

	/**
	 * Where to go together from an encounter: the city's places, as the city
	 * page's Go somewhere rows (art at the arrival phase, greyed when closed by
	 * then). Same shell as SleepModal.
	 */
	let {
		show = $bindable(false),
		day,
		hour,
		locationId,
		characterName,
		onGo
	}: {
		show: boolean;
		day: number;
		hour: number;
		/** Where you are now (left out of the list) */
		locationId: string;
		characterName: string;
		onGo: (locationId: string) => void;
	} = $props();

	let arrivalHour = $derived(addHours(day, hour, TRAVEL_HOURS).hour);
	let elsewhere = $derived(LOCATIONS.filter((l) => l.id !== locationId));

	function close() {
		show = false;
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
		aria-labelledby="go-together-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col"
		>
			<h3 id="go-together-title" class="text-xl font-bold text-[var(--text-primary)]">Go somewhere together</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				You and {characterName} head somewhere else. {TRAVEL_HOURS}
				{TRAVEL_HOURS === 1 ? 'hour' : 'hours'} to get anywhere.
			</p>

			<div class="space-y-3 mt-5 overflow-y-auto">
				{#each elsewhere as place (place.id)}
					{@const openOnArrival = isOpenAt(place, arrivalHour)}
					<button
						type="button"
						onclick={() => {
							show = false;
							onGo(place.id);
						}}
						disabled={!openOnArrival}
						title={place.description}
						class="w-full flex items-center gap-4 p-2 pr-4 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] transition hover:border-[var(--accent-primary)] disabled:hover:border-[var(--border-primary)] disabled:cursor-not-allowed {openOnArrival
							? ''
							: 'opacity-50'}"
					>
						<img
							src={sceneImage(place, arrivalHour)}
							alt=""
							class="w-28 aspect-video rounded-lg object-cover flex-shrink-0 bg-[var(--bg-tertiary)]"
						/>
						<div class="min-w-0 flex-1">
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
