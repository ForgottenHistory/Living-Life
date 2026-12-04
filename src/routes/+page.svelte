<script lang="ts">
	import type { PageData } from './$types';
	import { invalidateAll } from '$app/navigation';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import { clockLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { getLocation } from '$lib/game/city';

	let { data }: { data: PageData } = $props();

	let game = $derived(data.activeGame);

	// Which game a request is in flight for, so only that row's label changes.
	let busyId = $state<number | null>(null);
	let error = $state<string | null>(null);

	const money = formatMoney;

	async function switchTo(gameId: number) {
		if (busyId !== null) return;
		busyId = gameId;
		error = null;

		try {
			const response = await fetch(`/api/games/${gameId}/activate`, { method: 'POST' });
			if (!response.ok) {
				const result = await response.json().catch(() => ({}));
				error = result.error ?? 'Failed to switch game';
				return;
			}
			await invalidateAll();
		} catch {
			error = 'Network error. Please try again.';
		} finally {
			busyId = null;
		}
	}

	async function remove(gameId: number, cityName: string) {
		if (busyId !== null) return;
		if (!confirm(`Delete your life in ${cityName}? This can't be undone.`)) return;
		busyId = gameId;
		error = null;

		try {
			const response = await fetch(`/api/games/${gameId}`, { method: 'DELETE' });
			if (!response.ok) {
				const result = await response.json().catch(() => ({}));
				error = result.error ?? 'Failed to delete game';
				return;
			}
			await invalidateAll();
		} catch {
			error = 'Network error. Please try again.';
		} finally {
			busyId = null;
		}
	}
</script>

<svelte:head>
	<title>Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/">
	<div class="h-full overflow-y-auto">
		<div class="min-h-full flex flex-col max-w-5xl mx-auto px-8 py-10">
			{#if game}
				<!-- ── Active life ── -->
				<p class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
					Your life in
				</p>
				<div class="mt-2 flex items-center gap-10 flex-wrap">
					<div class="min-w-0">
						<h1 class="text-4xl font-bold text-[var(--text-primary)] leading-tight break-words">
							{game.cityName}
						</h1>
						<p class="text-sm text-[var(--text-muted)] mt-1.5 tabular-nums">
							{clockLabel(game.day, game.hour, game.minute)}
						</p>
					</div>

					<a
						href="/city"
						class="px-5 py-2.5 text-lg bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 transition whitespace-nowrap"
					>
						Continue &rarr;
					</a>

					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Where</p>
						<p class="text-xl font-semibold text-[var(--text-primary)]">
							{getLocation(game.locationId).name}
						</p>
					</div>

					<div>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Money</p>
						<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
							{money(game.money)}
						</p>
					</div>
				</div>

			{:else}
				<!-- ── No active life: starting one is the main thing on offer ── -->
				<div class="flex-1 flex flex-col justify-center">
					<div class="max-w-2xl">
						<p
							class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)] mb-4"
						>
							Living Life
						</p>
						<h1 class="text-5xl lg:text-6xl font-bold text-[var(--text-primary)] leading-[1.05]">
							A city, an apartment,<br />and the people in it.
						</h1>
						<p class="text-lg text-[var(--text-secondary)] mt-6 leading-relaxed">
							Pick a city, move into your apartment, and spend your days working, wandering and
							meeting people.
						</p>
						<div class="mt-10">
							<a
								href="/game/new"
								class="inline-block px-8 py-4 text-lg bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 transition"
							>
								Start a New Life
							</a>
						</div>
					</div>
				</div>
			{/if}

			{#if error}
				<p class="mt-6 text-sm text-[var(--error)]">{error}</p>
			{/if}

			<!-- ── Saves ── -->
			{#if game || data.otherGames.length > 0}
				<div class="mt-12 pt-6 border-t border-[var(--border-primary)]">
					<div class="flex items-center gap-4 flex-wrap mb-4">
						<h2 class="text-lg font-semibold text-[var(--text-primary)]">
							{game ? 'Other lives' : 'Paused lives'}
							<span class="text-[var(--text-muted)] font-normal ml-1">{data.otherGames.length}</span>
						</h2>
						{#if game}
							<a
								href="/game/new"
								class="px-5 py-2 text-sm bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl font-medium hover:bg-[var(--border-primary)] transition"
							>
								Start a New Life
							</a>
						{/if}
					</div>

					{#if data.otherGames.length === 0}
						<p class="text-sm text-[var(--text-muted)]">None yet.</p>
					{:else}
						<div class="space-y-2">
							{#each data.otherGames as other (other.id)}
								<div
									class="flex items-center gap-4 px-4 py-3 bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-xl"
								>
									<div class="flex-1 min-w-0">
										<p class="font-medium text-[var(--text-primary)] truncate">{other.cityName}</p>
										<p class="text-xs text-[var(--text-muted)] tabular-nums">
											{clockLabel(other.day, other.hour, other.minute)} · {money(other.money)}
										</p>
									</div>
									<button
										onclick={() => switchTo(other.id)}
										disabled={busyId !== null}
										class="px-4 py-1.5 text-sm bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-lg font-medium hover:bg-[var(--border-primary)] disabled:opacity-50 transition"
									>
										{busyId === other.id ? 'Switching…' : 'Play'}
									</button>
									<button
										onclick={() => remove(other.id, other.cityName)}
										disabled={busyId !== null}
										class="px-4 py-1.5 text-sm text-[var(--text-muted)] border border-transparent rounded-lg hover:border-[var(--error)] hover:text-[var(--error)] disabled:opacity-50 transition"
									>
										Delete
									</button>
								</div>
							{/each}
						</div>
					{/if}

					{#if game}
						<button
							onclick={() => game && remove(game.id, game.cityName)}
							disabled={busyId !== null}
							class="mt-6 text-sm text-[var(--text-muted)] hover:text-[var(--error)] disabled:opacity-50 transition"
						>
							Delete this life ({game.cityName})
						</button>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</MainLayout>
