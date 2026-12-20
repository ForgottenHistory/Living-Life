<script lang="ts">
	import { durationLabel, hourLabel, timeLabel, MINUTES_PER_HOUR } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { minutesLeftInShift, payFor, type Job } from '$lib/game/jobs';

	/**
	 * Before a shift: when to clock out. The hours from the next one to the
	 * shift's end, preselected to the end, with the time worked and the pay.
	 * Leaving early pays less and counts for less performance.
	 */
	let {
		show = $bindable(false),
		job,
		hour,
		minute,
		onStart
	}: {
		show: boolean;
		job: Job;
		hour: number;
		minute: number;
		onStart: (endHour: number) => void;
	} = $props();

	let endHour = $state(0);

	// Back to the full shift each time it opens
	$effect(() => {
		if (show) endHour = job.shift.end;
	});

	let options = $derived(Array.from({ length: Math.max(0, job.shift.end - hour) }, (_, i) => hour + 1 + i));
	let minutes = $derived(minutesLeftInShift(job, hour, minute) - (job.shift.end - endHour) * MINUTES_PER_HOUR);
</script>

{#if show}
	<div
		class="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
		onclick={(e) => {
			if (e.target === e.currentTarget) show = false;
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') show = false;
		}}
		role="dialog"
		aria-modal="true"
		aria-labelledby="shift-end-title"
		tabindex="-1"
	>
		<div class="bg-[var(--bg-secondary)] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--border-primary)]">
			<h3 id="shift-end-title" class="text-xl font-bold text-[var(--text-primary)]">Work as a {job.title}</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				It's {timeLabel(hour, minute)} and your shift runs until {hourLabel(job.shift.end)}. When do you want to clock out?
			</p>

			<div class="grid grid-cols-6 gap-2 mt-5">
				{#each options as option (option)}
					<button
						type="button"
						onclick={() => (endHour = option)}
						aria-pressed={endHour === option}
						class="py-2 rounded-lg text-sm tabular-nums border transition {endHour === option
							? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)] font-semibold'
							: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:border-[var(--border-secondary)] hover:text-[var(--text-primary)]'}"
					>
						{hourLabel(option)}
					</button>
				{/each}
			</div>

			<p class="text-sm text-[var(--text-primary)] mt-5 tabular-nums">
				Clock out at {hourLabel(endHour)}
				<span class="text-[var(--text-muted)]">· {durationLabel(minutes)} · +{formatMoney(payFor(job, minutes))}</span>
			</p>
			{#if endHour < job.shift.end}
				<p class="text-xs text-[var(--text-muted)] mt-1">Leaving early pays less, counts for less performance, and ends today's shift.</p>
			{/if}

			<div class="flex items-center gap-3 justify-end mt-6">
				<button onclick={() => (show = false)} class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition">
					Cancel
				</button>
				<button
					onclick={() => onStart(endHour)}
					class="px-6 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] hover:opacity-90 text-[var(--on-accent)] rounded-xl font-medium transition"
				>
					Start shift
				</button>
			</div>
		</div>
	</div>
{/if}
