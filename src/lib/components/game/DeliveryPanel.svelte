<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { addMinutes, durationLabel, hourLabel, timeLabel } from '$lib/game/clock';
	import { DELIVERY_MINUTES, deliveryQuote, orderOf, takingOrders } from '$lib/game/delivery';
	import { getHome } from '$lib/game/homes';
	import { absMinutes } from '$lib/game/jobs';
	import { MEALS, MEAL_MINUTES, type Meal } from '$lib/game/meals';
	import { formatMoney } from '$lib/game/money';
	import ActionRow from './ActionRow.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
	import { getCityActions } from './cityContext';

	/**
	 * Food delivery: the phone's app, where any meal in the city can be ordered
	 * to your home for more than it costs there, and in Do here at home the
	 * order itself (wait for it, eat it).
	 */
	let {
		game,
		part
	}: {
		game: Game;
		/** 'app': the menus and your order (the phone). 'home': waiting for it and eating it (Do here). */
		part: 'app' | 'home';
	} = $props();

	const city = getCityActions();

	let home = $derived(getHome(game.homeId));
	let atHome = $derived(!!home && game.locationId === home.id);
	let order = $derived(orderOf(game));
	let minutesLeft = $derived(
		order && order.dueAt !== null ? Math.max(0, order.dueAt - absMinutes(game.day, game.hour, game.minute)) : 0
	);
	let arrives = $derived(addMinutes(game.day, game.hour, game.minute, minutesLeft));
	let status = $derived(
		!order
			? ''
			: order.dueAt === null
				? 'At your door'
				: `Arrives at ${timeLabel(arrives.hour, arrives.minute)}, in ${durationLabel(minutesLeft)}`
	);

	async function place(meal: Meal) {
		const result = await city.act(`order:${meal.id}`, `/api/games/${game.id}/delivery/order`, { mealId: meal.id });
		if (result) city.setNotice(`${meal.name} is on its way to your ${home?.name ?? 'home'}.`);
	}

	async function wait() {
		const result = await city.passTime('delivery-wait', 'Waiting for your food…', getLocation(game.locationId).name, `/api/games/${game.id}/delivery/wait`);
		if (result) city.setNotice(city.passedOutNotice(result) ?? 'Your food is here.');
	}

	async function eat(meal: Meal) {
		const name = meal.name.toLowerCase();
		const result = await city.passTime('delivery-eat', `Eating: ${name}…`, getLocation(game.locationId).name, `/api/games/${game.id}/delivery/eat`);
		if (result) city.setNotice(city.passedOutNotice(result) ?? `You ate: ${name}.`);
	}
</script>

{#if part === 'home'}
	{#if order && atHome}
		<ActionRow
			title={order.meal.name}
			detail="{status}{order.dueAt === null ? ` · ${durationLabel(MEAL_MINUTES)}` : ''}"
			highlight={order.dueAt === null}
		>
			{#if order.dueAt === null}
				<button onclick={() => order && eat(order.meal)} disabled={city.busy() !== null} class={PRIMARY_BUTTON}>
					{city.busy() === 'delivery-eat' ? 'Eating…' : 'Eat'}
				</button>
			{:else}
				<button onclick={wait} disabled={city.busy() !== null} class={SECONDARY_BUTTON}>
					{city.busy() === 'delivery-wait' ? 'Waiting…' : 'Wait for it'}
				</button>
			{/if}
		</ActionRow>
	{/if}
{:else}
	{#if order}
		<section>
			<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Your order</h2>
			<ActionRow title={order.meal.name} detail="{getLocation(order.meal.locationId).name} · {status}" highlight>
				{#snippet below()}
					<p class="text-sm text-[var(--text-secondary)] mt-2">
						{#if !home}
							You've no home to eat it in.
						{:else if order?.dueAt === null}
							{atHome ? 'Put the phone down and eat.' : `It's waiting for you at your ${home.name}.`}
						{:else}
							On its way to your {home.name}. It'll wait at the door if you're out.
						{/if}
					</p>
				{/snippet}
			</ActionRow>
		</section>
	{/if}

	<section>
		<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-1">Order in</h2>
		<p class="text-xs text-[var(--text-secondary)] mb-4 tabular-nums">
			{#if home}
				To your {home.name} in {DELIVERY_MINUTES.min}–{DELIVERY_MINUTES.max} minutes
			{:else}
				You need a home to deliver to
			{/if}
		</p>
		<div class="space-y-4">
			{#each MEALS as meal (meal.id)}
				{@const kitchen = getLocation(meal.locationId)}
				{@const quote = deliveryQuote(meal)}
				{@const open = takingOrders(meal, game.hour)}
				{@const scene = sceneImage(kitchen, game.hour)}
				<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
					{#if scene}
						<img
							src={scene}
							alt=""
							class="w-full h-24 object-cover {open ? '' : 'opacity-40'}"
							onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
						/>
					{/if}
					<div class="p-4">
						<div class="flex items-baseline justify-between gap-3">
							<p class="font-semibold text-[var(--text-primary)]">{meal.name}</p>
							<p class="font-semibold text-[var(--text-primary)] tabular-nums">{formatMoney(quote.total)}</p>
						</div>
						<p class="text-xs text-[var(--text-muted)] mt-1">{kitchen.name}</p>
						<p class="text-xs text-[var(--text-secondary)] mt-2 tabular-nums">
							Food {formatMoney(quote.meal)} · Service {formatMoney(quote.serviceFee)} · Delivery {formatMoney(quote.deliveryFee)}
						</p>
						<div class="mt-3">
							{#if !open}
								<span class="text-xs text-[var(--text-muted)]">Closed{kitchen.hours ? ` · opens at ${hourLabel(kitchen.hours.open)}` : ''}</span>
							{:else if !home}
								<span class="text-xs text-[var(--text-muted)]">Nowhere to deliver to</span>
							{:else if order}
								<span class="text-xs text-[var(--text-muted)]">One order at a time</span>
							{:else if game.money < quote.total}
								<span class="text-xs text-[var(--text-muted)]">You can't afford it</span>
							{:else}
								<button onclick={() => place(meal)} disabled={city.busy() !== null} class="{PRIMARY_BUTTON} w-full">
									{city.busy() === `order:${meal.id}` ? 'Ordering…' : 'Order'}
								</button>
							{/if}
						</div>
					</div>
				</div>
			{/each}
		</div>
	</section>
{/if}
