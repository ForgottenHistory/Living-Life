<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { FavourView } from '$lib/server/services/peopleService';
	import { getLocation } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';
	import { MINUTES_PER_HOUR } from '$lib/game/clock';
	import { MOVE_HOURS, MOVE_WINDOW_HOURS, absoluteMinutes } from '$lib/game/people';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Favours people in your phone have asked (peopleService): say yes or no,
	 * and Do a move when you're at the place in time. In the city page's side
	 * column, under Lately.
	 */
	let { game, favours }: { game: Game; favours: FavourView[] } = $props();

	const city = getCityActions();

	/** Can you help them move right now: at the place, from the hour, before they give up. */
	function canDo(f: FavourView): boolean {
		if (f.kind !== 'move' || f.locationId !== game.locationId || f.day === null || f.hour === null) return false;
		const start = absoluteMinutes({ day: f.day, hour: f.hour, minute: 0 });
		const now = absoluteMinutes(game);
		return now >= start && now < start + MOVE_WINDOW_HOURS * MINUTES_PER_HOUR;
	}

	async function accept(f: FavourView) {
		const result = await city.act(`favour:${f.id}`, `/api/games/${game.id}/favours/accept`, { favourId: f.id });
		if (result)
			city.setNotice(
				f.kind === 'loan'
					? `You lent ${f.name} ${formatMoney(f.amount ?? 0)}.`
					: f.kind === 'event'
						? `You'll be there. It's in your meetups.`
						: `You told ${f.name} you'll help.`
			);
	}

	async function decline(f: FavourView) {
		const result = await city.act(`favour:${f.id}`, `/api/games/${game.id}/favours/decline`, { favourId: f.id });
		if (result) city.setNotice(f.state === 'accepted' ? `You backed out on ${f.name}.` : `You told ${f.name} no.`);
	}

	async function help(f: FavourView) {
		const result = await city.passTime(`favour:${f.id}`, `Carrying boxes for ${f.name}…`, getLocation(game.locationId).name, `/api/games/${game.id}/favours/do`, {
			body: { favourId: f.id }
		});
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You helped ${f.name} move. They owe you one.`);
	}
</script>

{#if favours.length > 0}
	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Favours</h2>
		<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
			{#each favours as f (f.id)}
				<div class="px-4 py-3 border-b border-[var(--border-primary)] last:border-b-0">
					<a href="/phone/{f.characterId}" class="text-sm font-semibold text-[var(--text-primary)] hover:underline">{f.name}</a>
					<p class="text-sm text-[var(--text-secondary)] mt-0.5">
						{f.state === 'accepted' ? 'You said yes:' : 'Asks you to'}
						{f.ask}.
					</p>
					<div class="flex items-center gap-2 flex-wrap mt-2">
						{#if canDo(f)}
							<button onclick={() => help(f)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
								{city.busy() === `favour:${f.id}` ? 'Helping…' : `Help · ${MOVE_HOURS} hours`}
							</button>
						{:else if f.state === 'asked'}
							{#if f.kind === 'loan' && game.money < (f.amount ?? 0)}
								<span class="text-xs text-[var(--text-muted)]">You don't have it</span>
							{:else}
								<button onclick={() => accept(f)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
									{f.kind === 'loan' ? `Lend ${formatMoney(f.amount ?? 0)}` : 'Say yes'}
								</button>
							{/if}
						{:else if f.kind === 'move'}
							<span class="text-xs text-[var(--text-muted)]">Be at {getLocation(f.locationId ?? '').name} on time</span>
						{:else}
							<span class="text-xs text-[var(--text-muted)]">In your meetups</span>
						{/if}
						<button onclick={() => decline(f)} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
							{f.state === 'accepted' ? 'Back out' : 'Say no'}
						</button>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}
