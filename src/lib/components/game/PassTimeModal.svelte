<script lang="ts">
	import { MINUTES_PER_DAY, MINUTES_PER_HOUR, addMinutes, durationLabel, timeLabel } from '$lib/game/clock';
	import { getLocation, openThrough } from '$lib/game/city';

	/**
	 * How long to spend together where you are: a quarter of an hour up to a
	 * whole day, each option greyed when the place would close before it's up.
	 * Same shell and grid as SleepModal.
	 */
	let {
		show = $bindable(false),
		hour,
		minute,
		locationId,
		characterName,
		onPass
	}: {
		show: boolean;
		hour: number;
		minute: number;
		locationId: string;
		characterName: string;
		onPass: (minutes: number) => void;
	} = $props();

	const QUARTER = 15;
	// Quarters up to the hour, then whole hours up to a day
	const OPTIONS = [
		...Array.from({ length: MINUTES_PER_HOUR / QUARTER - 1 }, (_, i) => (i + 1) * QUARTER),
		...Array.from({ length: MINUTES_PER_DAY / MINUTES_PER_HOUR }, (_, i) => (i + 1) * MINUTES_PER_HOUR)
	];

	let place = $derived(getLocation(locationId));
	let chosen = $state<number | null>(null);

	// Nothing picked each time it opens: the right amount depends on the moment
	$effect(() => {
		if (show) chosen = null;
	});

	function short(minutes: number): string {
		return minutes < MINUTES_PER_HOUR ? `${minutes} min` : `${minutes / MINUTES_PER_HOUR} h`;
	}

	function endsAt(minutes: number): string {
		const end = addMinutes(1, hour, minute, minutes);
		return timeLabel(end.hour, end.minute);
	}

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
		aria-labelledby="pass-time-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--border-primary)]"
		>
			<h3 id="pass-time-title" class="text-xl font-bold text-[var(--text-primary)]">Pass time</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				It's {timeLabel(hour, minute)}. How long do you spend with {characterName} at {place.name}?
			</p>

			<div class="grid grid-cols-6 gap-2 mt-5">
				{#each OPTIONS as option (option)}
					{@const open = openThrough(place, hour, minute, option)}
					<button
						type="button"
						onclick={() => (chosen = option)}
						disabled={!open}
						aria-pressed={chosen === option}
						title={open ? `Until ${endsAt(option)}` : `${place.name} closes before then`}
						class="py-2 rounded-lg text-sm tabular-nums border transition disabled:opacity-30 disabled:cursor-not-allowed {chosen ===
						option
							? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)] font-semibold'
							: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:border-[var(--border-secondary)] hover:text-[var(--text-primary)]'}"
					>
						{short(option)}
					</button>
				{/each}
			</div>

			<p class="text-sm text-[var(--text-primary)] mt-5 tabular-nums min-h-5">
				{#if chosen !== null}
					Until {endsAt(chosen)}
					<span class="text-[var(--text-muted)]">· {durationLabel(chosen)}</span>
				{:else if !openThrough(place, hour, minute, OPTIONS[0])}
					<span class="text-[var(--warning)]">{place.name} is about to close.</span>
				{/if}
			</p>

			<div class="flex items-center gap-3 justify-end mt-6">
				<button
					onclick={close}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition"
				>
					Cancel
				</button>
				<button
					onclick={() => {
						if (chosen === null) return;
						show = false;
						onPass(chosen);
					}}
					disabled={chosen === null}
					class="px-6 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] hover:opacity-90 disabled:opacity-50 text-[var(--on-accent)] rounded-xl font-medium transition"
				>
					Pass time
				</button>
			</div>
		</div>
	</div>
{/if}
