<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { ROULETTE_NUMBERS, betProblem, rouletteBetLabel, rouletteColour, type RouletteBet } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import WinBanner from './WinBanner.svelte';
	import { FRAME_MS, WHEEL_MS, reducedMotion, sleep, type Play } from './shared';
	import * as sound from './sounds.svelte';

	/** European wheel, one bet a spin, on the baize. */
	let { money, bet = $bindable(), busy, play }: { money: number; bet: number; busy: boolean; play: Play } = $props();

	/** The ball bouncing into its pocket before the result shows (matches `ballDrop`). */
	const BALL_SETTLE_MS = 350;

	let pickKind = $state<RouletteBet['kind']>('red');
	let pickDozen = $state<1 | 2 | 3>(1);
	let pickNumber = $state(17);
	let pick = $derived<RouletteBet>(
		pickKind === 'dozen' ? { kind: 'dozen', dozen: pickDozen } : pickKind === 'number' ? { kind: 'number', number: pickNumber } : { kind: pickKind }
	);
	let wheel = $state<number | null>(null);
	let spinning = $state(false);
	let result = $state<{ won: boolean; payout: number; net: number; stake: number } | null>(null);
	let rounds = $state(0);
	let issue = $derived(betProblem('roulette', bet, money));

	const PICKS: { kind: RouletteBet['kind']; label: string; pays: string; tone: string }[] = [
		{ kind: 'red', label: 'Red', pays: '1:1', tone: 'casino-pocket-red' },
		{ kind: 'black', label: 'Black', pays: '1:1', tone: 'casino-pocket-black' },
		{ kind: 'odd', label: 'Odd', pays: '1:1', tone: '' },
		{ kind: 'even', label: 'Even', pays: '1:1', tone: '' },
		{ kind: 'dozen', label: 'Dozen', pays: '2:1', tone: '' },
		{ kind: 'number', label: 'Number', pays: '35:1', tone: '' }
	];
	const DOZENS = [1, 2, 3] as const;
	const POCKET: Record<'red' | 'black' | 'green', string> = {
		red: 'casino-pocket-red',
		black: 'casino-pocket-black',
		green: 'casino-pocket-green'
	};

	/** A square on the layout: white chalk lines on the felt, gold when it's your bet. */
	function square(picked: boolean, tone = ''): string {
		return `px-2 py-2.5 rounded-lg text-sm font-black uppercase tracking-wide border-2 transition ${tone} ${
			picked
				? 'border-[var(--casino-gold)] shadow-[0_0_7px_color-mix(in_srgb,var(--casino-gold)_45%,transparent)] scale-[1.04]'
				: 'border-[var(--casino-cream)]/60 hover:border-[var(--casino-gold-light)]'
		}`;
	}

	async function spin() {
		spinning = true;
		result = null;
		const stake = bet;
		sound.ballLaunch();
		const request = play('roulette', { bet, pick });
		if (!reducedMotion()) {
			const until = performance.now() + WHEEL_MS;
			let delay = FRAME_MS;
			while (performance.now() < until) {
				wheel = Math.floor(Math.random() * ROULETTE_NUMBERS);
				sound.ballTick();
				await sleep(delay);
				delay *= 1.08;
			}
		}
		const done = await request;
		if (done) {
			wheel = done.number;
			sound.ballDrop();
			if (!reducedMotion()) await sleep(BALL_SETTLE_MS);
			result = { won: done.won, payout: done.payout, net: done.net, stake };
			rounds++;
			sound.result(done.net, stake);
		} else wheel = null;
		spinning = false;
	}
</script>

<div class="space-y-4">
	<BetPicker kind="roulette" bind:bet {money} disabled={busy || spinning} />

	<div class="relative casino-felt p-5 space-y-5 overflow-hidden">
		<div class="flex justify-center">
			<div class="relative w-44 h-44">
				<div class="casino-wheel absolute inset-0 {spinning ? 'casino-wheel-spin' : ''}"></div>
				<div class="absolute inset-0 flex items-center justify-center">
					<div
						class="w-16 h-16 rounded-full flex items-center justify-center text-3xl font-black tabular-nums border-2 border-[var(--casino-gold-light)] shadow-[0_0_8px_color-mix(in_srgb,var(--casino-gold)_45%,transparent)] {wheel ===
						null
							? 'bg-[var(--casino-ink)] text-[var(--casino-gold)]'
							: POCKET[rouletteColour(wheel)]}"
					>
						{wheel ?? '?'}
					</div>
				</div>
			</div>
		</div>
		<div class="min-h-16 flex items-center justify-center">
			{#if result && wheel !== null}
				{#key rounds}
					<WinBanner net={result.net} stake={result.stake} label="{wheel} {rouletteColour(wheel)} · {result.won ? `pays ${formatMoney(result.payout)}` : 'lost'}" />
				{/key}
			{:else}
				<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">{spinning ? 'No more bets!' : 'Place your bets'}</p>
			{/if}
		</div>
		<div class="grid grid-cols-3 gap-2">
			{#each PICKS as p (p.kind)}
				<button type="button" onclick={() => {
						pickKind = p.kind;
						sound.chip();
					}} disabled={busy || spinning} class={square(pickKind === p.kind, p.tone)}>
					{p.label} <span class="block text-[0.65rem] opacity-80">{p.pays}</span>
				</button>
			{/each}
		</div>
		{#if pickKind === 'dozen'}
			<div class="grid grid-cols-3 gap-2">
				{#each DOZENS as d (d)}
					<button type="button" onclick={() => {
							pickDozen = d;
							sound.chip();
						}} disabled={busy || spinning} class="{square(pickDozen === d)} tabular-nums">
						{(d - 1) * 12 + 1}–{d * 12}
					</button>
				{/each}
			</div>
		{:else if pickKind === 'number'}
			<div class="flex items-center gap-2 justify-center text-sm font-bold">
				<label for="roulette-number">Your number (0–{ROULETTE_NUMBERS - 1})</label>
				<input
					id="roulette-number"
					type="number"
					min="0"
					max={ROULETTE_NUMBERS - 1}
					step="1"
					bind:value={pickNumber}
					class="w-20 px-2 py-2 rounded-xl bg-[var(--casino-ink)] border-2 border-[var(--casino-gold)] text-[var(--casino-gold-light)] font-bold tabular-nums"
				/>
			</div>
		{/if}
		<div class="flex justify-center">
			<button type="button" onclick={spin} disabled={busy || spinning || issue !== null} class="casino-btn casino-btn-pulse">
				{spinning ? 'Spinning…' : `Spin · ${formatMoney(bet)} on ${rouletteBetLabel(pick)}`}
			</button>
		</div>
	</div>
</div>
