<script lang="ts">
	import { TRAVEL_HOURS, destinations, type Location } from '$lib/game/city';
	import { addHours } from '$lib/game/clock';
	import PlacePicker from './PlacePicker.svelte';

	/**
	 * Where to go: the city's places (PlacePicker), each as you'd find it on
	 * arrival, greyed when it's closed by then. The city page's Go somewhere
	 * and an encounter's Go somewhere together.
	 * Same shell as SleepModal.
	 */
	let {
		show = $bindable(false),
		day,
		hour,
		locationId,
		title,
		intro,
		invited = [],
		homeId = null,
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
		/** Someone's own places you're expected at (a meetup there), beside the city's */
		invited?: Location[];
		/** Where you live: the only home on the ladder you can go to */
		homeId?: string | null;
		onGo: (locationId: string) => void;
	} = $props();

	let arrivalHour = $derived(addHours(day, hour, TRAVEL_HOURS).hour);
	let elsewhere = $derived(destinations(locationId, homeId, invited));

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

			<div class="mt-4 overflow-y-auto pr-1">
				<PlacePicker places={elsewhere} atHour={arrivalHour} closedNote="Closed when you’d arrive" onPick={go} />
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
