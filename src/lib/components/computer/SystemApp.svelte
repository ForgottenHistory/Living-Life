<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';
	import { COMPUTERS, ELECTRONICS_STORE_ID, WALLPAPER_PLACES, computerTradeIn, getComputer } from '$lib/game/computer';
	import { getCityActions } from '$lib/components/game/cityContext';

	/**
	 * System: what this computer is, the desktop's wallpaper (a place in the
	 * city, which follows the time of day like the place does, or plain), and
	 * what an upgrade would cost.
	 */
	let { game }: { game: Game } = $props();

	const city = getCityActions();

	let computer = $derived(getComputer(game.computerId)!);
	let better = $derived(COMPUTERS.filter((c) => c.power > computer.power));

	function choose(wallpaper: string | null) {
		if (wallpaper === game.computerWallpaper) return;
		city.act(`wallpaper:${wallpaper}`, `/api/games/${game.id}/computer/wallpaper`, { wallpaper });
	}

	const HEADING = 'text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-3';
</script>

<div class="@container h-full overflow-y-auto p-5 space-y-7">
	<section class="flex items-center gap-5">
		<div class="w-16 h-16 rounded-2xl bg-[var(--bg-tertiary)] border border-[var(--border-secondary)] flex items-center justify-center flex-shrink-0">
			<svg class="w-8 h-8 text-[var(--text-primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
			</svg>
		</div>
		<div class="min-w-0">
			<h2 class="text-xl font-semibold text-[var(--text-primary)]">{computer.name}</h2>
			<p class="text-sm text-[var(--text-secondary)] mt-0.5">{computer.specs}</p>
			<p class="text-xs text-[var(--text-muted)] mt-1">Power {computer.power} of {COMPUTERS.length} · worth {formatMoney(computerTradeIn(computer))} traded in</p>
		</div>
	</section>

	<section>
		<h2 class={HEADING}>Wallpaper</h2>
		<div class="grid grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-5 gap-3">
			<button
				type="button"
				onclick={() => choose(null)}
				disabled={city.busy() !== null}
				aria-pressed={game.computerWallpaper === null}
				class="group text-left"
			>
				<span
					class="block aspect-video rounded-lg border-2 overflow-hidden desktop-plain {game.computerWallpaper === null
						? 'border-[var(--accent-primary)]'
						: 'border-[var(--border-primary)] group-hover:border-[var(--border-secondary)]'}"
				></span>
				<span class="block text-xs text-[var(--text-secondary)] mt-1.5">Plain</span>
			</button>
			{#each WALLPAPER_PLACES as id (id)}
				{@const place = getLocation(id)}
				{@const art = sceneImage(place, game.hour)}
				<button
					type="button"
					onclick={() => choose(id)}
					disabled={city.busy() !== null}
					aria-pressed={game.computerWallpaper === id}
					class="group text-left"
				>
					<span
						class="block aspect-video rounded-lg border-2 overflow-hidden bg-[var(--bg-tertiary)] {game.computerWallpaper === id
							? 'border-[var(--accent-primary)]'
							: 'border-[var(--border-primary)] group-hover:border-[var(--border-secondary)]'}"
					>
						{#if art}
							<img src={art} alt="" class="w-full h-full object-cover" loading="lazy" />
						{/if}
					</span>
					<span class="block text-xs text-[var(--text-secondary)] mt-1.5 truncate">{place.name}</span>
				</button>
			{/each}
		</div>
	</section>

	<section>
		<h2 class={HEADING}>Upgrades</h2>
		{#if better.length === 0}
			<p class="text-sm text-[var(--text-secondary)]">This is the best machine {getLocation(ELECTRONICS_STORE_ID).name} sells.</p>
		{:else}
			<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
				{#each better as option (option.id)}
					<div class="px-4 py-3 border-b border-[var(--border-primary)] last:border-b-0">
						<div class="flex items-baseline justify-between gap-3">
							<p class="text-sm font-semibold text-[var(--text-primary)]">{option.name}</p>
							<p class="text-sm tabular-nums text-[var(--text-primary)]">{formatMoney(Math.max(0, option.price - computerTradeIn(computer)))} after trade-in</p>
						</div>
						<p class="text-xs text-[var(--text-muted)] mt-0.5">{option.specs}</p>
					</div>
				{/each}
			</div>
			<p class="text-xs text-[var(--text-muted)] mt-2">Sold at {getLocation(ELECTRONICS_STORE_ID).name}. A new one needs setting up again.</p>
		{/if}
	</section>
</div>
