<script lang="ts">
	import type { Game } from '$lib/server/db/schema';
	import type { HackAppView } from '$lib/server/services/hackService';
	import type { UndertowView } from '$lib/server/services/undertowService';
	import { durationLabel, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { TIER_LABEL } from '$lib/game/hacking';
	import { SHOP_APP_NAME } from '$lib/game/dropship';
	import { ageLabel, compactMoney } from '$lib/game/memecoins';
	import { formatMoney } from '$lib/game/money';
	import { UNDERTOW_NAME, WASHES, veil, type WashId } from '$lib/game/undertow';
	import { getCityActions } from '$lib/components/game/cityContext';

	/**
	 * Undertow, the dark market on the home computer: things to buy, brokers for
	 * what you've stolen, suppliers for your shop, paid jobs, coin calls and the board, all in VEIL.
	 */
	let {
		game,
		data,
		openBlackout,
		openCoin
	}: {
		game: Game;
		data: { hack: HackAppView; market: UndertowView | null };
		openBlackout: () => void;
		/** Look a coin up on Hopium. */
		openCoin: (id: number) => void;
	} = $props();

	const city = getCityActions();

	const TABS = [
		{ id: 'market', label: 'Market' },
		{ id: 'brokers', label: 'Brokers' },
		{ id: 'suppliers', label: 'Suppliers' },
		{ id: 'jobs', label: 'Jobs' },
		{ id: 'coins', label: 'Coins' },
		{ id: 'board', label: 'The board' }
	] as const;
	let tab = $state<(typeof TABS)[number]['id']>('market');
	let outcome = $state<string | null>(null);

	const SECTIONS = [
		{ kind: 'software', label: 'Software', note: 'Yours for good' },
		{ kind: 'supply', label: 'One use', note: 'Gone once you use it' },
		{ kind: 'favour', label: 'Favours', note: 'Done at once' },
		{ kind: 'parcel', label: 'Parcels', note: 'Left somewhere in the city. A bad seller may never send it' }
	] as const;

	let market = $derived(data.market);
	let you = $derived(data.hack.hacker);
	let loot = $derived(data.hack.files.filter((f) => f.price !== null));
	const KIND_LABEL = { secret: 'Private files', dump: 'Data', paper: 'Company papers' } as const;

	async function send(key: string, path: string, body: object) {
		const result = await city.act(key, `/api/games/${game.id}/computer/${path}`, body);
		if (result) outcome = result.outcome;
		return result;
	}

	// ---- The wallet

	let amount = $state('');
	let sum = $derived(Math.max(0, Number(amount) || 0));
	const deposit = async () => (await send('tide-in', 'undertow/wallet', { amount: sum })) && (amount = '');
	const wash = async (id: WashId) => (await send(`tide-${id}`, 'undertow/wallet', { amount: sum, washId: id })) && (amount = '');
	const times = (n: number) => `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}×`;
	const stars = (rating: number) => '★'.repeat(Math.round(rating)) + '☆'.repeat(5 - Math.round(rating));
</script>

<div class="tide-bg @container h-full overflow-hidden select-text">
	{#if !market || !you}
		<div class="h-full flex items-center justify-center p-8 text-center">
			<div class="max-w-sm space-y-4">
				<h2 class="text-3xl font-black tracking-[0.15em] lowercase tide-violet">{UNDERTOW_NAME}</h2>
				<p class="text-sm tide-dim">Nobody here has a name, and you don't have a handle yet. Get one in Blackout and come back.</p>
				<button type="button" class="tide-btn" onclick={openBlackout}>Open Blackout</button>
			</div>
		</div>
	{:else}
		<div class="h-full flex flex-col">
			<header class="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 pt-4 pb-3">
				<div>
					<h2 class="text-2xl font-black tracking-[0.15em] lowercase tide-violet">{UNDERTOW_NAME}</h2>
					<p class="text-xs tide-dim">what sinks comes here</p>
				</div>
				<div class="ml-auto text-right">
					<p class="text-lg font-bold tabular-nums tide-gold">{veil(you.wallet)}</p>
					<p class="text-xs tide-dim">{you.handle} · {you.rank} · {you.rep} rep</p>
				</div>
			</header>
			<div class="flex gap-1 px-5 border-b border-[var(--tide-line)]" role="tablist">
				{#each TABS as t (t.id)}
					<button
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						onclick={() => (tab = t.id)}
						class="px-3 py-2 text-sm border-b-2 {tab === t.id ? 'border-[var(--tide-violet)] tide-violet font-bold' : 'border-transparent tide-dim hover:text-[var(--tide-text)]'}"
					>
						{t.label}{#if t.id === 'jobs' && market.offers.length > 0}<span class="text-xs ml-1.5">{market.offers.length}</span>{/if}
					</button>
				{/each}
			</div>

			<div class="flex-1 min-h-0 overflow-y-auto p-5 space-y-6">
				{#if outcome}
					<div class="tide-panel px-4 py-3 flex items-start gap-3 !border-[var(--tide-violet)]" role="status">
						<p class="text-sm flex-1">{outcome}</p>
						<button type="button" class="tide-dim hover:text-[var(--tide-text)]" onclick={() => (outcome = null)} aria-label="Dismiss">✕</button>
					</div>
				{/if}

				{#if tab === 'market'}
					<section class="tide-panel p-4">
						<div class="flex flex-wrap items-end gap-3">
							<label class="flex-1 min-w-32">
								<span class="tide-heading">Wallet</span>
								<input type="number" min="1" step="1" bind:value={amount} placeholder="Amount" class="tide-input w-full mt-1.5 tabular-nums" />
							</label>
							<button type="button" class="tide-btn-alt" disabled={sum <= 0 || sum > game.money || city.busy() !== null} onclick={deposit}>Pay in cash</button>
							{#each WASHES as w (w.id)}
								<button type="button" class="tide-btn-alt" disabled={sum <= 0 || sum > you.wallet || city.busy() !== null} onclick={() => wash(w.id)}>
									{w.label}{sum > 0 ? `: ${formatMoney(sum * (1 - w.fee))}` : ''}
								</button>
							{/each}
							<button type="button" class="text-xs tide-dim underline pb-2" onclick={() => (amount = String(Math.floor(you!.wallet)))}>All of it</button>
						</div>
						<p class="text-xs tide-dim mt-3">
							You have {formatMoney(game.money)} in cash. {WASHES.map((w) => `${w.label} keeps ${w.fee * 100}%: ${w.blurb.charAt(0).toLowerCase()}${w.blurb.slice(1)}`).join(' ')}
						</p>
					</section>

					{#if market.orders.length > 0}
						<section>
							<h3 class="tide-heading mb-2">On its way</h3>
							<ul class="space-y-2">
								{#each market.orders as order (order.id)}
									<li class="tide-panel px-4 py-3 text-sm">
										{#if order.place === null}
											{formatMoney(order.amount)} out of the wash on {weekdayLabel(order.at.day)}, {timeLabel(order.at.hour, order.at.minute)}
										{:else if order.ready}
											<span class="tide-gold font-bold">{order.name}</span> is at {order.place}, {order.spot}
										{:else}
											{order.name}, at {order.place} by {weekdayLabel(order.at.day)}, {timeLabel(order.at.hour, order.at.minute)}
										{/if}
									</li>
								{/each}
							</ul>
						</section>
					{/if}

					{#each SECTIONS as section (section.kind)}
						<section>
							<h3 class="tide-heading mb-2">{section.label} <span class="normal-case tracking-normal">· {section.note}</span></h3>
							<div class="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-3">
								{#each market.listings.filter((l) => l.kind === section.kind) as item (item.id)}
									<article class="tide-panel p-4 flex flex-col">
										<div class="flex items-baseline justify-between gap-3">
											<h4 class="font-bold">{item.name}</h4>
											<span class="text-sm tabular-nums tide-gold whitespace-nowrap">{veil(item.price)}</span>
										</div>
										<p class="text-sm tide-dim mt-1.5 italic">{item.pitch}</p>
										<p class="text-sm mt-2 flex-1">{item.effect}</p>
										<p class="text-xs tide-dim mt-3">
											<span class={item.rating < 4 ? 'tide-red' : 'tide-violet'} aria-label="{item.rating} out of 5">{stars(item.rating)}</span>
											{item.vendor}{item.review ? ` · "${item.review}"` : ''}
										</p>
										<div class="mt-3 flex justify-end">
											{#if item.problem}
												<span class="text-xs tide-dim py-2">{item.problem}</span>
											{:else}
												<button type="button" class="tide-btn" disabled={city.busy() !== null} onclick={() => send(`tide-buy:${item.id}`, 'undertow/buy', { listingId: item.id })}>
													{city.busy() === `tide-buy:${item.id}` ? 'Buying…' : 'Buy'}
												</button>
											{/if}
										</div>
									</article>
								{/each}
							</div>
						</section>
					{/each}
				{:else if tab === 'brokers'}
					<section>
						<h3 class="tide-heading mb-2">Buying today</h3>
						<div class="grid grid-cols-1 @xl:grid-cols-3 gap-3">
							{#each ['secret', 'dump', 'paper'] as const as kind (kind)}
								{@const d = market.demand[kind]}
								<div class="tide-panel p-4">
									<p class="font-bold">{KIND_LABEL[kind]}</p>
									<p class="text-xs tide-dim">{d.buyer}</p>
									<p class="mt-2 text-sm {d.times >= 1.1 ? 'tide-gold' : d.times < 0.9 ? 'tide-red' : ''}">{d.times >= 1.1 ? 'Paying well' : d.times < 0.9 ? 'Paying badly' : 'Paying the usual'} (×{d.times.toFixed(2)})</p>
								</div>
							{/each}
						</div>
					</section>
					{#if loot.length === 0}
						<p class="text-sm tide-dim text-center py-8">You've nothing to sell. Steal something in Blackout first.</p>
					{:else}
						<ul class="space-y-2">
							{#each loot as file (file.id)}
								<li class="tide-panel px-4 py-3 flex flex-wrap items-center gap-4">
									<div class="min-w-0 flex-1">
										<p class="font-bold truncate">{file.title}</p>
										<p class="text-xs tide-dim">{file.owner} · day {file.day}</p>
									</div>
									<button type="button" class="tide-btn" disabled={city.busy() !== null} onclick={() => send(`file:${file.id}`, 'hack/file', { fileId: file.id, use: 'sell' })}>Sell for {veil(file.price ?? 0)}</button>
								</li>
							{/each}
						</ul>
					{/if}
				{:else if tab === 'suppliers'}
					<p class="text-sm tide-dim">
						For people with a shop on {SHOP_APP_NAME}. Pay once for the introduction, then VEIL for whatever sells; what customers pay comes back to you as cash. Now and then customs opens a parcel, and that's the week gone.
					</p>
					<div class="grid grid-cols-1 @3xl:grid-cols-2 gap-3">
						{#each market.suppliers as s (s.id)}
							<article class="tide-panel p-4 flex flex-col">
								<div class="flex items-baseline justify-between gap-3">
									<h3 class="font-bold">{s.name}</h3>
									<span class="text-sm tabular-nums tide-gold whitespace-nowrap">{veil(s.fee)}</span>
								</div>
								<p class="text-xs tide-dim">{s.from} · {s.days} days in the post</p>
								<p class="text-sm tide-dim mt-2 italic">{s.pitch}</p>
								<p class="text-sm mt-2 flex-1">{s.goods.join(' · ')}</p>
								<p class="text-xs tide-dim mt-3">
									<span class={s.rating < 4 ? 'tide-red' : 'tide-violet'} aria-label="{s.rating} out of 5">{stars(s.rating)}</span>
									{s.vendor} · "{s.review}"
								</p>
								<div class="mt-3 flex justify-end">
									{#if s.problem}
										<span class="text-xs tide-dim py-2">{s.problem}</span>
									{:else}
										<button type="button" class="tide-btn" disabled={city.busy() !== null} onclick={() => send(`tide-meet:${s.id}`, 'undertow/supplier', { supplierId: s.id })}>Get introduced</button>
									{/if}
								</div>
							</article>
						{/each}
					</div>
				{:else if tab === 'jobs'}
					{#if market.jobs.length > 0}
						<section>
							<h3 class="tide-heading mb-2">Taken</h3>
							<ul class="space-y-2">
								{#each market.jobs as job (job.id)}
									<li class="tide-panel px-4 py-3 flex flex-wrap items-center gap-4 !border-[var(--tide-gold)]/60">
										<div class="min-w-0 flex-1">
											<p class="font-bold">{job.target}</p>
											<p class="text-xs tide-dim">{job.client} · {veil(job.reward)} · {job.dueDay === game.day ? 'today is the last day' : `until day ${job.dueDay}`}</p>
										</div>
										<button type="button" class="tide-btn-alt" onclick={openBlackout}>Open Blackout</button>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
					<section>
						<h3 class="tide-heading mb-2">Going</h3>
						{#if market.offers.length === 0}
							<p class="text-sm tide-dim py-4">Nobody needs anything today. It won't last.</p>
						{/if}
						<div class="grid grid-cols-1 @3xl:grid-cols-2 gap-3">
							{#each market.offers as offer (offer.id)}
								<article class="tide-panel p-4 flex flex-col {offer.characterId !== null ? '!border-[var(--tide-red)]/50' : ''}">
									<div class="flex items-baseline justify-between gap-3">
										<p class="text-sm tide-violet font-bold">{offer.client}</p>
										<span class="text-sm tabular-nums tide-gold">{veil(offer.reward)}</span>
									</div>
									<p class="text-sm mt-2 flex-1">{offer.brief}</p>
									<p class="text-xs mt-3 {offer.characterId !== null ? 'tide-red' : 'tide-dim'}">
										{offer.target}{offer.characterId !== null ? ', who is in your phone' : ''} · {TIER_LABEL[offer.tier]} · until day {offer.dueDay}
									</p>
									<div class="mt-3 flex justify-end">
										<button type="button" class="tide-btn" disabled={city.busy() !== null} onclick={() => send(`tide-job:${offer.id}`, 'undertow/job', { offerId: offer.id })}>Take it</button>
									</div>
								</article>
							{/each}
						</div>
					</section>
				{:else if tab === 'coins'}
					<section>
						<h3 class="tide-heading mb-2">What they're in <span class="normal-case tracking-normal">· Some of them want you to win. Some want you to buy theirs</span></h3>
						{#if market.coins.calls.length === 0}
							<p class="text-sm tide-dim py-4">Quiet today. If they're buying something, they aren't telling you yet.</p>
						{:else}
							<div class="grid grid-cols-1 @3xl:grid-cols-2 gap-3">
								{#each market.coins.calls as call (call.id)}
									<article class="tide-panel p-4 flex flex-col">
										<div class="flex items-baseline justify-between gap-3">
											<p class="text-sm tide-violet font-bold">{call.caller}</p>
											<span class="text-xs tide-dim tabular-nums whitespace-nowrap">{ageLabel(call.age)} ago</span>
										</div>
										<p class="text-sm mt-2 flex-1">{call.line}</p>
										<div class="mt-3 flex items-center gap-3">
											<span class="text-2xl" aria-hidden="true">{call.emoji}</span>
											<div class="min-w-0 flex-1">
												<p class="text-sm font-bold truncate">{call.name}</p>
												<p class="text-xs tabular-nums tide-dim">
													{compactMoney(call.then)} then ·
													{#if call.rugged}<span class="tide-red">rugged</span>{:else}<span class={call.now >= call.then ? 'tide-gold' : 'tide-red'}>{compactMoney(call.now)} now</span>{/if}
												</p>
											</div>
											<button type="button" class="tide-btn-alt" onclick={() => openCoin(call.coinId)}>See it on Hopium</button>
										</div>
									</article>
								{/each}
							</div>
						{/if}
					</section>
					<section>
						<h3 class="tide-heading mb-2">Who's talking <span class="normal-case tracking-normal">· Work for them or buy from them, and you hear it sooner</span></h3>
						<ul class="space-y-2">
							{#each market.coins.callers as caller (caller.handle)}
								<li class="tide-panel px-4 py-3">
									<div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
										<p class="font-bold">{caller.handle} <span class="text-xs font-normal tide-dim">{caller.about}</span></p>
										<p class="text-xs tide-dim tabular-nums">
											<span class={caller.points > 0 ? 'tide-gold' : ''}>{caller.tie}</span> ·
											{caller.heardAfter === 0 ? 'you hear it first' : `you hear it ${durationLabel(caller.heardAfter)} late`}{caller.next ? ` · ${caller.points}/${caller.next.min} to "${caller.next.label}"` : ''}
										</p>
									</div>
									{#if caller.record.length === 0}
										<p class="text-xs tide-dim mt-2">No calls old enough to judge.</p>
									{:else}
										<div class="mt-2 flex flex-wrap gap-1.5">
											{#each caller.record as call (call.id)}
												<span class="text-xs tabular-nums px-2 py-1 rounded border border-[var(--tide-line)]">
													${call.ticker} <span class={call.best >= 2 ? 'tide-gold' : 'tide-dim'}>{times(call.best)}</span>
													<span class="tide-dim">→</span> <span class={call.after >= 1 ? 'tide-gold' : 'tide-red'}>{times(call.after)}</span>
												</span>
											{/each}
										</div>
									{/if}
								</li>
							{/each}
						</ul>
						<p class="text-xs tide-dim mt-3">Their calls of the last ten days: the best it did in the day after, then where it ended up.</p>
					</section>
				{:else}
					<div class="space-y-3">
						{#each market.board as post, i (i)}
							<article class="tide-panel p-4">
								<p class="text-xs font-bold tide-violet">{post.by}</p>
								<p class="text-sm mt-1">{post.text}</p>
								{#if post.replies.length > 0}
									<ul class="mt-3 pl-3 border-l border-[var(--tide-line)] space-y-2">
										{#each post.replies as reply, n (n)}
											<li class="text-sm"><span class="text-xs font-bold {reply.by === you.handle ? 'tide-gold' : 'tide-dim'}">{reply.by}</span> {reply.text}</li>
										{/each}
									</ul>
								{/if}
							</article>
						{/each}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
