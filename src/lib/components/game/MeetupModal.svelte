<script lang="ts">
	import { LOCATIONS, getLocation } from '$lib/game/city';
	import { DAYS_PER_WEEK, HOURS_PER_DAY, hourLabel } from '$lib/game/clock';
	import { MEETUP_WAIT_HOURS, dayWord, meetupProblem, type Meetup } from '$lib/game/meetups';
	import PlacePicker from './PlacePicker.svelte';

	/**
	 * Plan a meetup you've agreed by text: a day, an hour, a place. They'll be
	 * there from that hour for MEETUP_WAIT_HOURS. Same shell as SleepModal; the
	 * places are PlacePicker's, as they'll be at that hour.
	 */
	let {
		show = $bindable(false),
		day,
		hour,
		minute,
		characterName,
		current,
		saving = false,
		onPlan,
		onCallOff
	}: {
		show: boolean;
		/** Now */
		day: number;
		hour: number;
		minute: number;
		characterName: string;
		/** The plan with them already, if any: the picker starts on it */
		current: Meetup | null;
		saving?: boolean;
		onPlan: (locationId: string, day: number, hour: number) => void;
		onCallOff: () => void;
	} = $props();

	// Public places only: a meetup is an encounter
	const places = LOCATIONS.filter((l) => l.isPublic);
	// The days ahead you can pick: this week, from today
	let days = $derived(Array.from({ length: DAYS_PER_WEEK }, (_, i) => day + i));

	let pickDay = $state(0);
	let pickHour = $state(0);
	let pickPlace = $state<string | null>(null);

	// Each opening starts on the plan you have, else the next hour
	$effect(() => {
		if (!show) return;
		if (current) {
			pickDay = current.day;
			pickHour = current.hour;
			pickPlace = current.locationId;
		} else {
			pickDay = hour + 1 < HOURS_PER_DAY ? day : day + 1;
			pickHour = (hour + 1) % HOURS_PER_DAY;
			pickPlace = null;
		}
	});

	const now = $derived({ day, hour, minute });
	/** An hour already started today can't be picked */
	function past(d: number, h: number): boolean {
		return d === day && h <= hour;
	}
	let problem = $derived(pickPlace ? meetupProblem(getLocation(pickPlace), pickDay, pickHour, now) : null);

	function pickDayChip(d: number) {
		pickDay = d;
		if (past(d, pickHour)) pickHour = (hour + 1) % HOURS_PER_DAY;
	}

	function close() {
		if (!saving) show = false;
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
		aria-labelledby="meetup-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-5xl w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col"
		>
			<h3 id="meetup-title" class="text-xl font-bold text-[var(--text-primary)]">Plan a meetup</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				When and where you agreed to meet {characterName}. They'll wait {MEETUP_WAIT_HOURS}
				{MEETUP_WAIT_HOURS === 1 ? 'hour' : 'hours'}.
			</p>

			<div class="mt-5 overflow-y-auto pr-1 space-y-5">
				<!-- Day -->
				<div class="flex flex-wrap gap-2">
					{#each days as d (d)}
						<button
							type="button"
							onclick={() => pickDayChip(d)}
							aria-pressed={pickDay === d}
							class="px-3 py-1.5 rounded-full text-sm font-medium border transition capitalize {pickDay === d
								? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
								: 'border-[var(--border-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-secondary)]'}"
						>
							{dayWord(d, day)}
						</button>
					{/each}
				</div>

				<!-- Hour, as SleepModal's grid -->
				<div class="grid grid-cols-8 sm:grid-cols-12 gap-2">
					{#each Array.from({ length: HOURS_PER_DAY }, (_, h) => h) as h (h)}
						<button
							type="button"
							onclick={() => (pickHour = h)}
							disabled={past(pickDay, h)}
							aria-pressed={pickHour === h}
							class="py-2 rounded-lg text-sm tabular-nums border transition disabled:opacity-30 disabled:cursor-not-allowed {pickHour === h
								? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)] font-semibold'
								: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:border-[var(--border-secondary)] hover:text-[var(--text-primary)]'}"
						>
							{hourLabel(h)}
						</button>
					{/each}
				</div>

				<!-- Place, as it is at that hour -->
				<PlacePicker
					{places}
					atHour={pickHour}
					closedNote="Closed at {hourLabel(pickHour)}"
					selectedId={pickPlace}
					onPick={(id) => (pickPlace = id)}
				/>
			</div>

			<p class="text-sm mt-5 tabular-nums {problem ? 'text-[var(--warning)]' : 'text-[var(--text-primary)]'}">
				{#if !pickPlace}
					Pick a place.
				{:else if problem}
					{problem}.
				{:else}
					Meet {characterName} at {getLocation(pickPlace).name}, {dayWord(pickDay, day)} at {hourLabel(pickHour)}
					<span class="text-[var(--text-muted)]">· they'll wait until {hourLabel((pickHour + MEETUP_WAIT_HOURS) % HOURS_PER_DAY)}</span>
				{/if}
			</p>

			<div class="flex items-center gap-3 mt-5">
				{#if current}
					<button
						type="button"
						onclick={onCallOff}
						disabled={saving}
						class="px-4 py-2 text-sm text-[var(--text-muted)] border border-transparent rounded-xl hover:border-[var(--error)] hover:text-[var(--error)] disabled:opacity-50 transition"
					>
						Call it off
					</button>
				{/if}
				<div class="flex-1"></div>
				<button
					type="button"
					onclick={close}
					disabled={saving}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition disabled:opacity-50"
				>
					Cancel
				</button>
				<button
					type="button"
					onclick={() => pickPlace && onPlan(pickPlace, pickDay, pickHour)}
					disabled={saving || !pickPlace || problem !== null}
					class="px-6 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] hover:opacity-90 disabled:opacity-50 text-[var(--on-accent)] rounded-xl font-medium transition"
				>
					{saving ? 'Planning…' : 'Plan'}
				</button>
			</div>
		</div>
	</div>
{/if}
