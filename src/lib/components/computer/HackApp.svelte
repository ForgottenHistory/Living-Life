<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { Game } from '$lib/server/db/schema';
	import type { OpeningView } from '$lib/server/services/hackOpeningService';
	import type { Debrief, HackAppView } from '$lib/server/services/hackService';
	import { durationLabel } from '$lib/game/clock';
	import { COMPUTERS, getComputer } from '$lib/game/computer';
	import {
		HACK_APP_NAME,
		HACK_MINUTES,
		HANDLE_MAX,
		RAID_FINE,
		RIG,
		TIER_LABEL,
		TIER_LEVEL,
		cleanHandle,
		raidChance,
		traceMs,
		type HackView,
		type Tier
	} from '$lib/game/hacking';
	import { PRACTICE_MARK } from '$lib/game/hackMarks';
	import { getSlip, scannerSlots } from '$lib/game/hackOpenings';
	import { formatMoney } from '$lib/game/money';
	import { LISTINGS, UNDERTOW_NAME, veil } from '$lib/game/undertow';
	import { getCityActions } from '$lib/components/game/cityContext';
	import Decrypt from './hacking/Decrypt.svelte';
	import HackSession from './hacking/HackSession.svelte';
	import Vault from './hacking/Vault.svelte';
	import { connect as dial, good, hackSound, tick, toggleHackMute } from './hacking/sounds.svelte';

	/**
	 * Blackout: hacking from the home computer. Pick a handle, take
	 * one of the ways in the scanner has found, get in and out before the trace closes, and read what you took. Its data
	 * comes with the app (`/api/phone-app/blackout`), like the bigger phone apps.
	 */
	let { game, data, reload, openMarket }: { game: Game; data: HackAppView; reload: () => void; openMarket: () => void } = $props();

	const city = getCityActions();

	type Tab = 'scanner' | 'vault' | 'leeches' | 'rig';
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'scanner', label: 'Scanner' },
		{ id: 'vault', label: 'Vault' },
		{ id: 'leeches', label: 'Leeches' },
		{ id: 'rig', label: 'Rig' }
	];
	let tab = $state<Tab>('scanner');
	/** The hack you're in; one left running when the app was closed is picked up again. */
	// svelte-ignore state_referenced_locally
	let session = $state<HackView | null>(data.session);
	let debrief = $state<Debrief | null>(null);
	let you = $derived(data.hacker);
	let computer = $derived(getComputer(game.computerId)!);
	let rig = $derived(you ? { power: computer.power, level: you.level, tools: you.tools, heat: game.heat } : null);
	const traceSeconds = (tier: Tier, power = computer.power) => (rig ? Math.round(traceMs({ ...rig, power }, tier) / 1000) : 0);

	/** The scanner's own finds, and how many slots are still looking. Jobs and bait come on top. */
	let jobs = $derived(data.openings.filter((o) => o.group === 'job'));
	let finds = $derived(data.openings.filter((o) => o.group !== 'job'));
	let slots = $derived(scannerSlots(computer.power));
	let empty = $derived(Math.max(0, slots - finds.filter((o) => o.group === 'open').length));

	/** How long it's open, roughly: to the hour once there are some left. */
	const leftLabel = (minutes: number) => (minutes < 60 ? durationLabel(minutes) : minutes < 48 * 60 ? durationLabel(Math.floor(minutes / 60) * 60) : days(Math.floor(minutes / (24 * 60))));

	let baitSearch = $state('');
	let baitable = $derived(data.bait.people.filter((p) => p.name.toLowerCase().includes(baitSearch.trim().toLowerCase())));
	async function sendBait(characterId: number) {
		const result = await city.act('hack-bait', `/api/games/${game.id}/computer/hack/bait`, { characterId });
		if (result) baitSearch = '';
	}

	// While a file is being decrypted, look again now and then
	const poll = setInterval(() => {
		if (!session && data.files.some((f) => f.pending && !f.readyAt)) reload();
	}, 3000);
	onDestroy(() => clearInterval(poll));

	// ---- Signing up

	let handle = $state('');
	const BOOT = [
		'BLACKOUT 0.9: no warranty, no refunds, no names',
		'routing through 14 countries .......... ok',
		'telling them you are a fridge ......... ok',
		'deleting this installer ............... ok',
		'',
		'Everyone in this city has a password.',
		'Most of them are the name of a pet.'
	].join('\n');

	async function signUp(event: SubmitEvent) {
		event.preventDefault();
		const name = cleanHandle(handle);
		if (!name) return;
		if (await city.act('hack-handle', `/api/games/${game.id}/computer/hack/handle`, { handle: name })) good();
	}

	// ---- In and out

	async function start(target: { opening: string } | { practice: true }) {
		dial();
		const result = await city.act('hack-start', `/api/games/${game.id}/computer/hack/start`, target);
		if (result) {
			debrief = null;
			session = result.session;
		}
	}

	async function end(last: HackView) {
		const url = `/api/games/${game.id}/computer/hack/finish`;
		// Practice, and backing out where you came in, take no time
		const given = Object.keys(getSlip(last.slip)?.entry ?? {}).length > 0 ? 1 : 0;
		const { loot } = last;
		const nothing = loot.money === 0 && loot.files.length === 0 && !loot.leech && !loot.objective;
		const free = last.practice || (nothing && last.nodes.filter((n) => n.open).length <= given);
		const result = free ? await city.act('hack-finish', url) : await city.passTime('hack-finish', 'Covering your tracks…', 'At your computer', url);
		session = null;
		if (!result) return;
		debrief = result.debrief;
		city.setNotice(city.passedOutNotice(result));
	}

	async function pull(id: number) {
		if (!confirm('Take the leech off?')) return;
		await city.act(`leech:${id}`, `/api/games/${game.id}/computer/hack/leech`, { leechId: id });
	}

	const END_TITLE: Record<Debrief['end'], string> = {
		clean: 'You got out',
		traced: 'They traced you',
		raided: 'They found you',
		practice: 'That was practice',
		nothing: 'You backed out'
	};
	const toolName = (id: string) => LISTINGS.find((l) => l.id === id)?.name ?? id;
	const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
</script>

{#snippet practice()}
	<section class="hack-panel p-4 flex flex-wrap items-center gap-4">
		<div class="flex-1 min-w-60">
			<h3 class="font-bold hack-cyan">{PRACTICE_MARK.name}</h3>
			<p class="text-xs hack-dim mt-0.5">{PRACTICE_MARK.about} All eight kinds of lock are in it, and everything that can hit you back.</p>
		</div>
		<button type="button" class={you?.hacks === 0 ? 'hack-btn' : 'hack-btn-alt'} disabled={city.busy() !== null} onclick={() => start({ practice: true })}>Practise</button>
	</section>
{/snippet}

{#snippet guard(tier: Tier)}
	<span class="text-xs whitespace-nowrap {tier === 1 ? 'hack-green' : tier === 2 ? 'hack-amber' : 'hack-red'}" title="Security: {TIER_LABEL[tier]}">{'▮'.repeat(tier)}{'▯'.repeat(3 - tier)} {TIER_LABEL[tier]}</span>
{/snippet}

{#snippet card(o: OpeningView)}
	{@const shut = o.problem !== null || o.wait > 0}
	<article class="hack-panel p-4 flex flex-col gap-3 {shut ? 'opacity-60' : ''}">
		<div class="flex items-center gap-3">
			{#if o.image}
				<img src={o.image} alt="" class="hack-photo w-12 h-14 rounded object-cover object-top flex-shrink-0" />
			{:else}
				<span class="w-12 h-14 rounded border border-[var(--hack-line)] flex items-center justify-center text-2xl hack-dim flex-shrink-0" aria-hidden="true">{o.kind === 'mark' ? '$' : '?'}</span>
			{/if}
			<div class="min-w-0 flex-1">
				<h4 class="font-bold text-lg leading-tight break-words {o.named ? 'hack-green' : 'hack-dim'}">{o.name}</h4>
				<div class="flex flex-wrap items-center gap-x-3 mt-0.5">
					{@render guard(o.tier)}
					{#if o.group === 'bait'}<span class="text-xs hack-cyan">Took your bait</span>{/if}
					{#if o.knowsYou}<span class="text-xs hack-red">Knows what you did</span>{:else if o.leech}<span class="text-xs hack-dim">Leech running</span>{/if}
				</div>
			</div>
		</div>
		<div>
			<p class="font-bold">{o.slip}</p>
			<p class="text-sm hack-dim mt-0.5">{o.start}</p>
			{#if o.job}
				<p class="text-sm hack-amber mt-1">{o.job.client} pays {veil(o.job.reward)}</p>
			{/if}
		</div>
		<div class="mt-auto flex items-center justify-between gap-3">
			{#if o.left !== null}
				<span class="text-sm tabular-nums {o.left < 120 ? 'hack-red' : 'hack-dim'}">{leftLabel(o.left)} left</span>
			{:else if o.job}
				<span class="text-sm {o.job.dueDay === game.day ? 'hack-red' : 'hack-dim'}">{o.job.dueDay === game.day ? 'Today only' : `Until day ${o.job.dueDay}`}</span>
			{/if}
			{#if o.problem}
				<span class="text-sm hack-dim text-right">{o.problem}</span>
			{:else if o.wait > 0}
				<span class="text-sm hack-dim text-right">On their guard for {days(o.wait)}</span>
			{:else}
				<button type="button" class="hack-btn" disabled={city.busy() !== null} onclick={() => start({ opening: o.id })}>Break in</button>
			{/if}
		</div>
	</article>
{/snippet}

<div class="hack-bg @container h-full overflow-hidden select-text">
	{#if !you}
		<!-- First time in -->
		<div class="h-full overflow-y-auto flex items-center justify-center p-6">
			<div class="w-full max-w-lg space-y-6">
				<h2 class="hack-glitch hack-glow hack-green text-5xl font-black tracking-[0.12em]" data-text="BLACKOUT">BLACKOUT</h2>
				<p class="text-sm leading-relaxed hack-dim"><Decrypt text={BOOT} ms={2200} /></p>
				<form onsubmit={signUp} class="flex items-end gap-3">
					<label class="flex-1">
						<span class="hack-heading">Pick a handle</span>
						<input class="hack-input w-full text-lg" bind:value={handle} maxlength={HANDLE_MAX} autocomplete="off" spellcheck="false" placeholder="not your real name" oninput={tick} />
					</label>
					<button type="submit" class="hack-btn" disabled={!cleanHandle(handle) || city.busy() !== null}>Log in</button>
				</form>
			</div>
		</div>
	{:else if session}
		<HackSession gameId={game.id} initial={session} handle={you.handle} supplies={you.supplies} onEnd={end} />
	{:else}
		<div class="h-full flex flex-col">
			<header class="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 pt-4 pb-3">
				<h2 class="hack-glitch hack-glow hack-green text-2xl font-black tracking-[0.12em]" data-text={HACK_APP_NAME.toUpperCase()}>{HACK_APP_NAME.toUpperCase()}</h2>
				<p class="text-sm"><span class="hack-green font-bold">{you.handle}</span> <span class="hack-dim">· {you.rank} · {you.hacks} hack{you.hacks === 1 ? '' : 's'}</span></p>
				<div class="ml-auto flex items-center gap-4 text-xs">
					<span class="tabular-nums hack-amber">{veil(you.wallet)}</span>
					<button type="button" class="hack-btn-alt" onclick={openMarket}>{UNDERTOW_NAME}</button>
					<button type="button" class="hack-btn-alt" onclick={toggleHackMute} aria-pressed={hackSound.muted}>{hackSound.muted ? 'Sound off' : 'Sound on'}</button>
				</div>
			</header>
			<div class="flex gap-1 px-5 border-b border-[var(--hack-line)]" role="tablist">
				{#each TABS as t (t.id)}
					<button
						type="button"
						role="tab"
						aria-selected={tab === t.id}
						onclick={() => {
							tick();
							tab = t.id;
						}}
						class="px-3 py-2 text-sm border-b-2 {tab === t.id ? 'border-[var(--hack-green)] hack-green font-bold' : 'border-transparent hack-dim hover:text-[var(--hack-text)]'}"
					>
						{t.label}{#if t.id === 'vault' && data.files.some((f) => !f.saved)}<span class="text-xs ml-1.5">{data.files.filter((f) => !f.saved).length}</span>{/if}{#if t.id === 'leeches'}<span class="text-xs ml-1.5">{data.leeches.length}/{you.slots}</span>{/if}
					</button>
				{/each}
			</div>

			<div class="flex-1 min-h-0">
				{#if tab === 'vault'}
					<Vault gameId={game.id} files={data.files} autoDelete={you.autoDeleteSold} />
				{:else}
					<div class="h-full overflow-y-auto p-5 space-y-6">
						{#if tab === 'scanner'}
							{#if debrief}
								<section class="hack-panel p-4 border-l-4 {debrief.end === 'traced' || debrief.end === 'raided' ? '!border-l-[var(--hack-red)]' : '!border-l-[var(--hack-green)]'}" role="status">
									<div class="flex items-start justify-between gap-4">
										<div>
											<p class="hack-heading">{debrief.name}</p>
											<h3 class="text-xl font-black {debrief.end === 'traced' || debrief.end === 'raided' ? 'hack-red' : 'hack-green'}">{END_TITLE[debrief.end]}</h3>
										</div>
										<button type="button" class="hack-btn-alt" onclick={() => (debrief = null)}>Close</button>
									</div>
									<div class="text-sm mt-2 space-y-1">
										{#if debrief.end === 'practice'}
											<p class="hack-dim">Nothing was real. The next one is: a trace takes about {traceSeconds(1)} seconds on your rig, and mistakes shorten it.</p>
										{:else if debrief.end === 'nothing'}
											<p class="hack-dim">You took nothing, and nobody will know you were there.</p>
										{:else if debrief.end === 'traced'}
											<p>You pulled the plug. Everything you'd copied is gone, and the police have a little more to go on.</p>
										{:else if debrief.end === 'raided'}
											<p>{debrief.outcome}</p>
										{:else}
											{#if debrief.money > 0}<p>{veil(debrief.money)} in your wallet.</p>{/if}
											{#if debrief.files.length > 0}<p>Decrypting in your Vault: {debrief.files.join(', ')}.</p>{/if}
											{#if debrief.leech}<p>Your leech is feeding.</p>{/if}
											{#if debrief.reward > 0}<p class="hack-amber">The job paid {veil(debrief.reward)}. {debrief.after}</p>{/if}
											{#if debrief.knowsYou}
												<p class="hack-red">{debrief.name} noticed, and knows it was you.</p>
											{:else if debrief.noticed}
												<p class="hack-amber">They've noticed somebody was in there. Not who.</p>
											{:else}
												<p class="hack-dim">Nobody noticed a thing.</p>
											{/if}
										{/if}
										{#if debrief.xp > 0}
											<p class="text-xs hack-dim tabular-nums">Hacking +{debrief.xp} XP{debrief.levelUp ? `, now level ${debrief.levelUp}` : ''} · police heat +{debrief.heat}</p>
										{/if}
									</div>
									{#if debrief.files.length > 0}
										<button type="button" class="hack-btn mt-3" onclick={() => (tab = 'vault')}>Open the Vault</button>
									{/if}
								</section>
							{/if}

							{#if you.hacks === 0}{@render practice()}{/if}

							{#if jobs.length > 0}
								<section>
									<h3 class="hack-heading mb-2">Paid jobs</h3>
									<div class="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-3">
										{#each jobs as o (o.id)}{@render card(o)}{/each}
									</div>
								</section>
							{/if}

							<section>
								<h3 class="hack-heading mb-2">Open right now <span class="normal-case tracking-normal">· each works once, and closes by itself</span></h3>
								<div class="grid grid-cols-1 @2xl:grid-cols-2 @5xl:grid-cols-3 gap-3">
									{#each finds as o (o.id)}{@render card(o)}{/each}
									{#each Array.from({ length: empty }, (_, i) => i) as i (i)}
										<div class="rounded border border-dashed border-[var(--hack-line)] min-h-40 flex items-center justify-center hack-dim text-sm"><span class="hack-pulse">Scanning…</span></div>
									{/each}
								</div>
								{#if computer.power < COMPUTERS.at(-1)!.power}
									<p class="text-xs hack-dim mt-2">Your {computer.name.toLowerCase()} finds {slots} at a time. A better one finds more.</p>
								{/if}
							</section>

							<section class="hack-panel p-4">
								<h3 class="font-bold hack-cyan">Bait somebody</h3>
								{#if data.bait.waiting}
									<p class="mt-1">Waiting for <span class="hack-green font-bold">{data.bait.waiting}</span> to click. It can take a few days.</p>
								{:else}
									<p class="text-sm hack-dim mt-0.5">Send one person you know a link. If they click it, you get a way in. It takes a few days, and it might not work.</p>
									{#if data.bait.people.length === 0}
										<p class="text-sm hack-dim mt-3">You don't know anybody yet.</p>
									{:else}
										<input class="hack-input w-full mt-3" bind:value={baitSearch} autocomplete="off" spellcheck="false" placeholder="Search by name" aria-label="Search people you know" />
										<ul class="mt-2 max-h-60 overflow-y-auto divide-y divide-[var(--hack-line)]">
											{#each baitable as p (p.characterId)}
												<li class="flex items-center gap-3 py-2 pr-2 {p.problem ? 'opacity-60' : ''}">
													<span class="min-w-0 flex-1"><span class="font-bold">{p.name}</span> <span class="text-xs hack-dim">{p.about}</span></span>
													{@render guard(p.tier)}
													{#if p.problem}
														<span class="text-xs hack-dim text-right">{p.problem}</span>
													{:else}
														<button type="button" class="hack-btn-alt" disabled={city.busy() !== null} onclick={() => sendBait(p.characterId)}>Send</button>
													{/if}
												</li>
											{:else}
												<li class="py-2 text-sm hack-dim">Nobody by that name.</li>
											{/each}
										</ul>
									{/if}
								{/if}
							</section>

							<p class="text-xs hack-dim">
								They trace you in about <span class="hack-green tabular-nums">{traceSeconds(1)}s</span>{computer.power > 1 ? `, or ${traceSeconds(computer.power as Tier)}s at the best guarded you can take on` : ''}{game.heat > 0 ? ', less while the police are interested in you' : ''}. Get out before that and
								what you took is yours. A hack takes {durationLabel(HACK_MINUTES[1])} to {durationLabel(HACK_MINUTES[3])} of your day.
							</p>

							{#if you.hacks > 0}{@render practice()}{/if}
						{:else if tab === 'leeches'}
							<p class="text-sm hack-dim">
								Left on a bank account, a leech feeds you every day until somebody finds it. Your {computer.name.toLowerCase()} runs {you.slots} at
								a time. Buy them on {UNDERTOW_NAME}.
							</p>
							{#if data.leeches.length === 0}
								<p class="text-sm hack-dim text-center py-10">None running.</p>
							{:else}
								<ul class="space-y-2">
									{#each data.leeches as leech (leech.id)}
										<li class="hack-panel px-4 py-3 flex flex-wrap items-center gap-4">
											<div class="min-w-0 flex-1">
												<p class="font-bold hack-green truncate">{leech.name}</p>
												<p class="text-xs hack-dim">Attached {leech.days === 0 ? 'today' : `${days(leech.days)} ago`} · {veil(leech.earned)} so far</p>
											</div>
											<span class="text-sm tabular-nums hack-amber">{veil(leech.daily)} a day</span>
											<button type="button" class="hack-btn-alt" disabled={city.busy() !== null} onclick={() => pull(leech.id)}>Take off</button>
										</li>
									{/each}
								</ul>
							{/if}
						{:else}
							<section>
								<h3 class="hack-heading mb-2">What a computer can do in here</h3>
								<div class="grid grid-cols-1 @2xl:grid-cols-3 gap-3">
									{#each COMPUTERS as c (c.id)}
										{@const r = RIG[c.power]}
										{@const mine = c.id === computer.id}
										<div class="hack-panel p-4 {mine ? '!border-[var(--hack-green)]' : ''}">
											<p class="font-bold {mine ? 'hack-green' : ''}">{c.name}</p>
											<p class="text-xs hack-dim">{mine ? 'Yours' : formatMoney(c.price)}</p>
											<dl class="mt-3 text-xs space-y-1.5">
												{#each [['Breaks into', c.power === 1 ? 'Soft' : c.power === 2 ? 'up to Hardened' : 'everything'], ['Openings at once', String(scannerSlots(c.power))], ['Trace takes', `${traceSeconds(1, c.power)}s`], ['Copies and decrypts', `${r.speed}× speed`], ['Breach buffer', `${r.buffer} codes`], ['Leeches at once', String(r.slots)]] as [what, much] (what)}
													<div class="flex justify-between gap-2"><dt class="hack-dim">{what}</dt><dd class="tabular-nums {mine ? 'hack-green' : ''}">{much}</dd></div>
												{/each}
											</dl>
										</div>
									{/each}
								</div>
							</section>
							<section>
								<h3 class="hack-heading mb-2">Software</h3>
								{#if you.tools.length === 0}
									<p class="text-sm hack-dim">None yet. <button type="button" class="hack-green underline" onclick={openMarket}>{UNDERTOW_NAME}</button> sells what you need.</p>
								{:else}
									<ul class="text-sm space-y-1">
										{#each you.tools as id (id)}
											<li><span class="hack-green font-bold">{toolName(id)}</span> <span class="hack-dim">{LISTINGS.find((l) => l.id === id)?.effect}</span></li>
										{/each}
									</ul>
								{/if}
								<p class="text-sm hack-dim mt-3 tabular-nums">Smoke ×{you.supplies.smoke ?? 0} · Leech ×{you.supplies.leech ?? 0} · Zero-day ×{you.supplies.zeroday ?? 0} · Eject Button ×{you.supplies.eject ?? 0}</p>
							</section>
							<section class="text-sm hack-dim space-y-1">
								<h3 class="hack-heading mb-2">Getting caught</h3>
								<p>
									Hacking level {you.level}. Hardened targets take level {TIER_LEVEL[2]}, a Fortress level {TIER_LEVEL[3]}. Each level gives you more time.
								</p>
								<p class="tabular-nums">
									If they trace you, the police are at your door {Math.round(raidChance(1, game.heat) * 100)}% of the time for a Soft target, {Math.round(raidChance(3, game.heat) * 100)}% for a Fortress. Fines run from {formatMoney(RAID_FINE[1])} to {formatMoney(RAID_FINE[3])}.
								</p>
								<p>Traced {you.traced} time{you.traced === 1 ? '' : 's'} so far.</p>
							</section>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
