<script lang="ts">
	import {
		HOURS_PER_DAY,
		WAKE_HOUR,
		addMinutes,
		durationLabel,
		hourLabel,
		minutesUntilWake,
		timeLabel,
		weekdayLabel
	} from '$lib/game/clock';

	let {
		show = $bindable(false),
		day,
		hour,
		minute,
		sleeping = false,
		title = 'Sleep',
		onSleep
	}: {
		show: boolean;
		day: number;
		hour: number;
		minute: number;
		sleeping?: boolean;
		/** The heading, e.g. "Sleep with Mara" */
		title?: string;
		onSleep: (wakeHour: number) => void;
	} = $props();

	let wakeHour = $state(WAKE_HOUR);

	// Back to the usual morning each time it opens, rather than whatever was
	// picked last night.
	$effect(() => {
		if (show) wakeHour = WAKE_HOUR;
	});

	// The next 24 hours in order from now, so the grid reads like a clock you
	// move forward on — tonight's hours first, then tomorrow's.
	let options = $derived(
		Array.from({ length: HOURS_PER_DAY }, (_, i) => (hour + 1 + i) % HOURS_PER_DAY)
	);

	let minutes = $derived(minutesUntilWake(hour, minute, wakeHour));
	let wakeAt = $derived(addMinutes(day, hour, minute, minutes));
	let whenLabel = $derived(
		wakeAt.day === day ? 'today' : wakeAt.day === day + 1 ? 'tomorrow' : weekdayLabel(wakeAt.day)
	);

	function close() {
		if (!sleeping) show = false;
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
		aria-labelledby="sleep-title"
		tabindex="-1"
	>
		<div
			class="bg-[var(--bg-secondary)] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--border-primary)]"
		>
			<h3 id="sleep-title" class="text-xl font-bold text-[var(--text-primary)]">{title}</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				It's {timeLabel(hour, minute)}. When do you want to wake up?
			</p>

			<div class="grid grid-cols-6 gap-2 mt-5">
				{#each options as option (option)}
					<button
						type="button"
						onclick={() => (wakeHour = option)}
						aria-pressed={wakeHour === option}
						class="py-2 rounded-lg text-sm tabular-nums border transition {wakeHour === option
							? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)] font-semibold'
							: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:border-[var(--border-secondary)] hover:text-[var(--text-primary)]'}"
					>
						{hourLabel(option)}
					</button>
				{/each}
			</div>

			<p class="text-sm text-[var(--text-primary)] mt-5 tabular-nums">
				Wake up {whenLabel} at {hourLabel(wakeHour)}
				<span class="text-[var(--text-muted)]">· {durationLabel(minutes)} of sleep</span>
			</p>

			<div class="flex items-center gap-3 justify-end mt-6">
				<button
					onclick={close}
					disabled={sleeping}
					class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition disabled:opacity-50"
				>
					Cancel
				</button>
				<button
					onclick={() => onSleep(wakeHour)}
					disabled={sleeping}
					class="px-6 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] hover:opacity-90 disabled:opacity-50 text-[var(--on-accent)] rounded-xl font-medium transition"
				>
					{sleeping ? 'Sleeping…' : 'Sleep'}
				</button>
			</div>
		</div>
	</div>
{/if}
