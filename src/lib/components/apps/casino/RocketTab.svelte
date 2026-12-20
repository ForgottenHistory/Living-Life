<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { formatMoney } from '$lib/game/money';
	import { autoCashoutProblem, betProblem, crashMsFor, crashMultiplierAt } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import WinBanner from './WinBanner.svelte';
	import * as sound from './sounds.svelte';
	import type { Apply, Play, Rocket } from './shared';

	/**
	 * The rocket (a crash game): the multiplier climbs from 1.00× in real time
	 * until the rocket blows up. Cash out before it does, by hand or at an
	 * auto cash-out you set. The server keeps the time and decides; the page
	 * keeps a watch request open that answers when the flight ends by itself.
	 */
	let {
		money,
		bet = $bindable(),
		busy,
		rocket,
		play,
		apply,
		gameId
	}: { money: number; bet: number; busy: boolean; rocket: Rocket | null; play: Play; apply: Apply; gameId: number } = $props();

	/** Auto cash-out target (empty = none). */
	let autoValue = $state<number | null>(null);
	let auto = $derived(typeof autoValue === 'number' && Number.isFinite(autoValue) ? autoValue : null);
	let issue = $derived(betProblem('crash', bet, money) ?? autoCashoutProblem(auto));

	let flying = $derived(rocket !== null && rocket.outcome === null);
	/** The multiplier shown, and the climb so far for the chart (ms after lift-off, multiplier). */
	let shown = $state(1);
	let trail = $state<[number, number][]>([[0, 1]]);
	let ended = $state(0);
	let cashing = $state(false);
	/** After you cash out the rocket flies on to where it would have blown (`coasting`), then blows (`blown`). */
	let coasting = $state(false);
	let blown = $state(false);
	/** Where you got off, on the chart (ms after lift-off, multiplier). */
	let cashPoint = $state<[number, number] | null>(null);

	let frame: number | null = null;
	let engine: ReturnType<typeof sound.engine> = null;
	/** performance.now() at lift-off, by this page's clock. */
	let liftedAt = 0;
	/** The flight being watched (a new launch starts a new one). */
	let flight = 0;

	function stopFlight() {
		if (frame !== null) cancelAnimationFrame(frame);
		frame = null;
		engine?.stop();
		engine = null;
	}

	/** Fly the rocket on screen from where the server says it is, and watch for the end. */
	function fly(view: Rocket) {
		stopFlight();
		const id = ++flight;
		coasting = false;
		blown = false;
		cashPoint = null;
		liftedAt = performance.now() - view.elapsed;
		trail = [[0, 1]];
		engine = sound.engine();
		const step = () => {
			const ms = performance.now() - liftedAt;
			shown = crashMultiplierAt(ms);
			engine?.set(shown);
			const last = trail[trail.length - 1];
			if (ms - last[0] > 80) trail = [...trail, [ms, shown]];
			frame = requestAnimationFrame(step);
		};
		step();
		watch(id);
	}

	/** Keep a watch open until the flight ends (it answers "still flying" now and then: ask again). */
	async function watch(id: number) {
		while (id === flight) {
			let result;
			try {
				const res = await fetch(`/api/games/${gameId}/casino/crash/watch`, { method: 'POST' });
				result = await res.json().catch(() => null);
				if (!res.ok || !result) return;
			} catch {
				// Lost the server for a moment: look again shortly
				await new Promise((r) => setTimeout(r, 1000));
				continue;
			}
			if (id !== flight) return;
			if (result.rocket?.outcome) {
				land(result);
				return;
			}
		}
	}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	function land(result: any, applied = false) {
		const view: Rocket = result.rocket;
		const id = ++flight;
		const wasFlying = frame !== null;
		if (!applied) apply(result);
		ended++;
		if (view.outcome === 'crashed') {
			stopFlight();
			shown = view.crashAt ?? shown;
			blown = true;
			sound.boom();
			return;
		}
		sound.result((view.returned ?? 0) - view.stake, view.stake);
		const at = view.cashedAt ?? shown;
		const crashAt = view.crashAt ?? at;
		if (!wasFlying || crashAt <= at) {
			stopFlight();
			shown = at;
			blown = crashAt <= at;
			return;
		}
		// Got off in time: the rocket carries on without you until it blows
		cashPoint = [crashMsFor(at), at];
		coasting = true;
		const blowAt = crashMsFor(crashAt);
		if (frame !== null) cancelAnimationFrame(frame);
		const step = () => {
			if (id !== flight) return;
			const ms = performance.now() - liftedAt;
			if (ms >= blowAt) {
				stopFlight();
				shown = crashAt;
				trail = [...trail, [blowAt, crashAt]];
				coasting = false;
				blown = true;
				sound.boom();
				return;
			}
			shown = crashMultiplierAt(ms);
			engine?.set(shown);
			const last = trail[trail.length - 1];
			if (ms - last[0] > 80) trail = [...trail, [ms, shown]];
			frame = requestAnimationFrame(step);
		};
		step();
	}

	async function launch() {
		// Launching again skips the rest of the last flight
		flight++;
		stopFlight();
		coasting = false;
		sound.liftOff();
		const done = await play('crash/launch', { bet, auto });
		if (done?.rocket) {
			if (done.rocket.outcome) land(done, true);
			else fly(done.rocket);
		}
	}

	async function cashOut() {
		cashing = true;
		const done = await play('crash/cashout');
		cashing = false;
		if (done?.rocket?.outcome) land(done, true);
	}

	// A flight already in the air when the app opened (or came back to this screen); in the browser only
	onMount(() => {
		if (rocket && !rocket.outcome) fly(rocket);
	});
	if (rocket?.outcome) shown = rocket.outcome === 'cashed' ? (rocket.cashedAt ?? 1) : (rocket.crashAt ?? 1);
	blown = rocket?.outcome === 'crashed';

	onDestroy(() => {
		flight++;
		stopFlight();
	});

	/** The chart's scale: at least 8 seconds and 2×, growing with the flight (headroom keeps the rocket under the number). */
	let chart = $derived.by(() => {
		const end = trail[trail.length - 1];
		const maxMs = Math.max(8000, end[0] * 1.1);
		const maxM = Math.max(2, end[1] * 1.6);
		const pts = trail.map(([ms, m]) => [(ms / maxMs) * 100, 60 - ((m - 1) / (maxM - 1)) * 56] as const);
		const tip = pts[pts.length - 1];
		const cash = cashPoint ? [(cashPoint[0] / maxMs) * 100, 60 - ((cashPoint[1] - 1) / (maxM - 1)) * 56] : null;
		return { line: pts.map((p) => p.join(',')).join(' '), tip, cash };
	});

	/** The rocket has gone off (with you on it, or after you got off). */
	let crashed = $derived(blown);
	let cashedOut = $derived(rocket?.outcome === 'cashed');
</script>

<div class="space-y-4">
	<!-- The settings stay put during a flight (disabled), so the page doesn't jump -->
	<BetPicker kind="crash" bind:bet {money} disabled={busy || flying} />

	<div class="relative casino-panel overflow-hidden">
		<!-- Night sky -->
		<div class="relative h-56 @md:h-64 bg-gradient-to-b from-[var(--casino-ink)] via-[var(--casino-bg-from)] to-[var(--casino-bg-to)]">
			<div
				class="absolute inset-0 opacity-60 bg-[radial-gradient(circle,var(--casino-cream)_0_1px,transparent_1.5px)] bg-[length:28px_28px]"
				aria-hidden="true"
			></div>
			<svg class="absolute inset-0 w-full h-full" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
				<polyline
					points={chart.line}
					fill="none"
					stroke={crashed ? 'var(--casino-red)' : 'var(--casino-gold)'}
					stroke-width="1.2"
					vector-effect="non-scaling-stroke"
					style="stroke-width: 3px"
				/>
			</svg>
			{#if chart.cash}
				<span
					class="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
					style="left: {chart.cash[0]}%; top: {(chart.cash[1] / 60) * 100}%"
				>
					<span class="block w-3 h-3 rounded-full bg-[var(--casino-green)] border-2 border-[var(--casino-cream)]"></span>
					<span class="mt-1 text-[10px] font-black uppercase tracking-wider casino-neon-green whitespace-nowrap">You · {cashPoint?.[1].toFixed(2)}×</span>
				</span>
			{/if}
			{#if flying || rocket}
				<span
					class="absolute text-3xl @md:text-4xl -translate-x-1/2 -translate-y-1/2 transition-none"
					style="left: {Math.min(92, Math.max(6, chart.tip[0]))}%; top: {(Math.max(8, chart.tip[1]) / 60) * 100}%"
					aria-hidden="true">{crashed ? '💥' : '🚀'}</span
				>
			{/if}
			<div class="absolute inset-x-0 top-5 flex flex-col items-center pointer-events-none">
				<p
					class="text-5xl @md:text-6xl font-black tabular-nums {crashed
						? 'casino-neon-red'
						: cashedOut && !coasting
							? 'casino-neon-green'
							: 'casino-neon-gold'}"
				>
					{shown.toFixed(2)}×
				</p>
				{#if flying && rocket}
					<p class="mt-1 text-sm font-black tabular-nums casino-neon-green">{formatMoney(Math.round(rocket.stake * shown * 100) / 100)}</p>
					{#if rocket.autoCashout}
						<p class="text-xs font-bold text-[var(--casino-text-dim)]">Auto cash-out at {rocket.autoCashout}×</p>
					{/if}
				{:else if coasting && rocket}
					<p class="mt-1 text-sm font-black uppercase tracking-widest casino-neon-green">You got off at {rocket.cashedAt}×</p>
				{:else if crashed}
					<p class="mt-1 text-sm font-black uppercase tracking-widest casino-neon-red">Blew up!</p>
				{/if}
			</div>
		</div>

		<div class="p-4 space-y-4">
			<div class="min-h-16 flex items-center justify-center">
				{#if rocket && rocket.outcome}
					{#key ended}
						<WinBanner
							net={(rocket.returned ?? 0) - rocket.stake}
							stake={rocket.stake}
							label={rocket.outcome === 'cashed'
								? coasting
									? `Cashed out at ${rocket.cashedAt}×`
									: `Cashed out at ${rocket.cashedAt}× · it blew at ${rocket.crashAt}×`
								: `Blew up at ${rocket.crashAt}×`}
						/>
					{/key}
				{:else if flying}
					<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">Higher… higher…</p>
				{:else}
					<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">How high dare you go?</p>
				{/if}
			</div>

			<div class="flex items-center gap-2 justify-center text-sm font-bold">
				<label for="rocket-auto">Auto cash-out at</label>
				<input
					id="rocket-auto"
					type="number"
					min="1.01"
					step="0.01"
					placeholder="off"
					bind:value={autoValue}
					disabled={flying}
					class="disabled:opacity-50 w-24 px-2 py-2 rounded-xl bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] text-[var(--casino-gold-light)] font-bold tabular-nums"
				/>
				<span>×</span>
			</div>
			{#if !flying && issue && !betProblem('crash', bet, money)}
				<p class="text-center text-xs font-semibold casino-neon-red">{issue}</p>
			{/if}

			<div class="flex justify-center">
				{#if flying && rocket}
					<button type="button" onclick={cashOut} disabled={cashing} class="casino-btn casino-btn-pulse text-lg w-80 max-w-full">
						Cash out · {formatMoney(Math.round(rocket.stake * shown * 100) / 100)}
					</button>
				{:else}
					<button type="button" onclick={launch} disabled={busy || issue !== null} class="casino-btn casino-btn-pulse text-lg w-80 max-w-full">
						Launch · {formatMoney(bet)}
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>
