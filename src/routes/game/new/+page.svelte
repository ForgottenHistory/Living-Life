<script lang="ts">
	import type { PageData } from './$types';
	import { goto } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import { DEFAULT_STARTING_MONEY, DEFAULT_START_HOUR, hourLabel } from '$lib/game/clock';
	import { ASPIRATIONS } from '$lib/game/goals';

	let { data }: { data: PageData } = $props();

	let cityName = $state('');
	let startingMoney = $state<number | null>(DEFAULT_STARTING_MONEY);
	let aspiration = $state<string | null>(null);

	let saving = $state(false);
	let error = $state<string | null>(null);

	let canSubmit = $derived(cityName.trim().length > 0 && !saving);

	async function start(e: SubmitEvent) {
		e.preventDefault();
		if (!canSubmit) return;

		saving = true;
		error = null;

		try {
			const response = await fetch('/api/games', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					cityName: cityName.trim(),
					startingMoney,
					aspiration
				})
			});

			if (!response.ok) {
				const result = await response.json().catch(() => ({}));
				error = result.error ?? 'Failed to start a new life';
				return;
			}

			// Straight into the game, as Tenants does after setup.
			await goto('/city');
		} catch {
			error = 'Network error. Please try again.';
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>New Life | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/game/new">
	<div class="h-full overflow-y-auto">
		<div class="max-w-2xl mx-auto px-8 py-10">
			<a href="/" class="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] transition">
				&larr; Back
			</a>
			<h1 class="text-3xl font-bold text-[var(--text-primary)] mt-3">Start a New Life</h1>
			<p class="text-[var(--text-secondary)] mt-2">
				You wake up on day 1, a Monday, at {hourLabel(DEFAULT_START_HOUR)}, in a small studio
				apartment.
			</p>

			<form
				onsubmit={start}
				class="mt-8 bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border-primary)] p-6 space-y-5"
			>
				<div>
					<label for="city-name" class="block text-sm font-medium text-[var(--text-secondary)] mb-2">
						City name
					</label>
					<input
						id="city-name"
						type="text"
						bind:value={cityName}
						placeholder="Northport"
						class="w-full px-4 py-2.5 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] placeholder-[var(--text-muted)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
					/>
				</div>

				<div>
					<label
						for="starting-money"
						class="block text-sm font-medium text-[var(--text-secondary)] mb-2"
					>
						Starting money
					</label>
					<input
						id="starting-money"
						type="number"
						min="0"
						step="1"
						bind:value={startingMoney}
						class="w-full px-4 py-2.5 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] placeholder-[var(--text-muted)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
					/>
				</div>

				<div>
					<p class="block text-sm font-medium text-[var(--text-secondary)] mb-2">Life goal</p>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
						{#each [null, ...ASPIRATIONS] as option (option?.id ?? 'none')}
							{@const selected = aspiration === (option?.id ?? null)}
							<button
								type="button"
								onclick={() => (aspiration = option?.id ?? null)}
								aria-pressed={selected}
								class="text-left px-4 py-3 rounded-xl border transition {selected
									? 'border-[var(--accent-primary)] bg-[var(--bg-tertiary)]'
									: 'border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--text-muted)]'}"
							>
								<span class="block text-sm font-medium text-[var(--text-primary)]">{option?.label ?? 'No goal yet'}</span>
								<span class="block text-xs text-[var(--text-muted)] mt-1">{option?.pitch ?? 'Just live. You can pick one later.'}</span>
							</button>
						{/each}
					</div>
				</div>

				{#if error}
					<p class="text-sm text-[var(--error)]">{error}</p>
				{/if}

				<div class="flex items-center gap-3 pt-2">
					<button
						type="submit"
						disabled={!canSubmit}
						class="px-6 py-2.5 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition"
					>
						{saving ? 'Starting…' : 'Start'}
					</button>
					<a
						href="/"
						class="px-6 py-2.5 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl font-medium hover:bg-[var(--border-primary)] transition"
					>
						Cancel
					</a>
				</div>
			</form>
		</div>
	</div>
</MainLayout>
