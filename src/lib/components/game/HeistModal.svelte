<script lang="ts">
	import { weekdayLabel, DAYS_PER_WEEK } from '$lib/game/clock';
	import { HEIST_MAX_CREW, HEIST_START_HOUR } from '$lib/game/underworld';

	/**
	 * Planning the heist: who comes (friends in your phone, up to
	 * HEIST_MAX_CREW) and which night. Same shell as CallOverModal.
	 */
	let {
		show = $bindable(false),
		day,
		choices,
		crew,
		nightDay,
		onPlan
	}: {
		show: boolean;
		day: number;
		choices: { characterId: number; name: string; image: string | null; level: string }[];
		crew: number[];
		nightDay: number | null;
		onPlan: (crew: number[], nightDay: number) => void;
	} = $props();

	let picked = $state<number[]>([]);
	let night = $state(0);

	// Fresh from the current plan each time it opens
	$effect(() => {
		if (show) {
			picked = [...crew];
			night = nightDay ?? day;
		}
	});

	// The coming week's nights, from tonight
	let nights = $derived(Array.from({ length: DAYS_PER_WEEK }, (_, i) => day + i));

	function toggle(id: number) {
		if (picked.includes(id)) picked = picked.filter((p) => p !== id);
		else if (picked.length < HEIST_MAX_CREW) picked = [...picked, id];
	}

	function close() {
		show = false;
	}

	function nightName(d: number): string {
		return d === day ? 'Tonight' : d === day + 1 ? 'Tomorrow' : weekdayLabel(d);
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
		aria-labelledby="heist-title"
		tabindex="-1"
	>
		<div class="bg-[var(--bg-secondary)] rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[90vh] flex flex-col">
			<h3 id="heist-title" class="text-xl font-bold text-[var(--text-primary)]">Plan the heist</h3>
			<p class="text-sm text-[var(--text-secondary)] mt-1">
				Bring up to {HEIST_MAX_CREW} friends: each one helps, and each one takes a cut. If it goes wrong, they won't forgive you.
			</p>

			<div class="overflow-y-auto mt-5 space-y-5">
				<div>
					<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-2">The night (from {String(HEIST_START_HOUR).padStart(2, '0')}:00)</p>
					<div class="flex flex-wrap gap-2">
						{#each nights as d (d)}
							<button
								type="button"
								onclick={() => (night = d)}
								class="px-3 py-1.5 rounded-lg text-sm border transition {night === d
									? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]'
									: 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:border-[var(--accent-primary)]'}"
							>
								{nightName(d)}
							</button>
						{/each}
					</div>
				</div>

				<div>
					<p class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-2">Crew · {picked.length} of {HEIST_MAX_CREW}</p>
					{#if choices.length === 0}
						<p class="text-sm text-[var(--text-muted)]">No friends in your phone yet. You can go alone.</p>
					{/if}
					<div class="space-y-3">
						{#each choices as c (c.characterId)}
							{@const on = picked.includes(c.characterId)}
							<button
								type="button"
								onclick={() => toggle(c.characterId)}
								disabled={!on && picked.length >= HEIST_MAX_CREW}
								class="w-full flex items-center gap-4 p-2 pr-4 text-left rounded-xl border bg-[var(--bg-secondary)] transition disabled:opacity-50 disabled:cursor-not-allowed {on
									? 'border-[var(--accent-primary)]'
									: 'border-[var(--border-primary)] hover:border-[var(--accent-primary)]'}"
							>
								{#if c.image}
									<img src={c.image} alt="" class="w-12 h-12 rounded-lg object-cover object-top flex-shrink-0 bg-[var(--bg-tertiary)]" />
								{:else}
									<div class="w-12 h-12 rounded-lg flex-shrink-0 bg-[var(--bg-tertiary)] flex items-center justify-center text-[var(--text-muted)]">
										{c.name.charAt(0)}
									</div>
								{/if}
								<div class="min-w-0 flex-1">
									<p class="font-semibold text-[var(--text-primary)] truncate">{c.name}</p>
									<p class="text-xs mt-1 text-[var(--text-muted)]">{c.level}</p>
								</div>
								<span class="text-xs text-[var(--text-muted)]">{on ? '✓ In' : ''}</span>
							</button>
						{/each}
					</div>
				</div>
			</div>

			<div class="flex justify-end gap-2 mt-5">
				<button type="button" onclick={close} class="px-4 py-2 text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] rounded-xl transition">
					Cancel
				</button>
				<button
					type="button"
					onclick={() => {
						show = false;
						onPlan(picked, night);
					}}
					class="px-5 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 transition"
				>
					Plan it
				</button>
			</div>
		</div>
	</div>
{/if}
