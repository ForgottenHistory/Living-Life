<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { REEL, SLOT_ONE_STAR, SLOT_TRIPLES, SLOT_TWO_STARS, betProblem, glyphOf, type SlotSymbol } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import WinBanner from './WinBanner.svelte';
	import { FRAME_MS, SPIN_MS, reducedMotion, sleep, type Play } from './shared';
	import * as sound from './sounds.svelte';

	/** Gap between one reel stopping and the next. */
	const STOP_GAP_MS = 220;

	/** Three reels, one line, in a red cabinet with lights on top. */
	let { money, bet = $bindable(), busy, play }: { money: number; bet: number; busy: boolean; play: Play } = $props();

	let reels = $state<SlotSymbol[]>(['seven', 'seven', 'seven']);
	let spinning = $state(false);
	let result = $state<{ payout: number; net: number; stake: number } | null>(null);
	let rounds = $state(0);
	let issue = $derived(betProblem('slots', bet, money));

	/** Each symbol's colour on the cream reel. */
	const SYMBOL_CLASS: Record<SlotSymbol, string> = {
		club: 'text-[var(--casino-ink)]',
		spade: 'text-[var(--casino-ink)]',
		heart: 'text-[var(--casino-red)]',
		diamond: 'text-[var(--casino-red)]',
		star: 'text-[var(--casino-gold-deep)]',
		seven: 'text-[var(--casino-red)] italic'
	};

	async function spin() {
		spinning = true;
		result = null;
		const stake = bet;
		sound.lever();
		const request = play('slots', { bet });
		if (!reducedMotion()) {
			const until = performance.now() + SPIN_MS;
			while (performance.now() < until) {
				reels = [0, 1, 2].map(() => REEL[Math.floor(Math.random() * REEL.length)].symbol);
				sound.reelTick();
				await sleep(FRAME_MS);
			}
		}
		const done = await request;
		if (done) {
			const line: SlotSymbol[] = done.line;
			if (reducedMotion()) reels = line;
			else {
				// The reels slam to a stop one at a time, left to right; the rest keep rolling
				for (let stop = 0; stop < line.length; stop++) {
					const until = performance.now() + (stop === 0 ? 0 : STOP_GAP_MS);
					while (performance.now() < until) {
						reels = reels.map((r, i) => (i < stop ? line[i] : REEL[Math.floor(Math.random() * REEL.length)].symbol));
						sound.reelTick();
						await sleep(FRAME_MS);
					}
					reels = reels.map((r, i) => (i <= stop ? line[i] : r));
					sound.reelStop(stop);
				}
			}
			result = { payout: done.payout, net: done.net, stake };
			rounds++;
			sound.result(done.net, stake);
		}
		spinning = false;
	}
</script>

<div class="space-y-4">
	<BetPicker kind="slots" bind:bet {money} disabled={busy || spinning} />

	<div class="relative casino-cabinet p-4 space-y-4 overflow-hidden">
		<div class="casino-bulbs rounded-full"></div>
		<p class="text-center casino-marquee text-2xl">★ Lucky 7s ★</p>
		<div class="flex justify-center gap-2 p-3 rounded-xl bg-[var(--casino-ink)] border-2 border-[var(--casino-gold-deep)]">
			{#each reels as symbol, i (i)}
				<div
					class="casino-reel w-20 h-24 @md:w-24 @md:h-28 flex items-center justify-center text-5xl @md:text-6xl font-black {SYMBOL_CLASS[symbol]} {spinning
						? 'casino-reel-blur'
						: ''}"
				>
					{glyphOf(symbol)}
				</div>
			{/each}
		</div>
		<div class="min-h-16 flex items-center justify-center">
			{#if result}
				{#key rounds}
					<WinBanner net={result.net} stake={result.stake} label={result.payout > 0 ? `Pays ${formatMoney(result.payout)}` : 'Nothing'} />
				{/key}
			{:else}
				<p class="text-sm font-bold uppercase tracking-widest casino-neon-gold">{spinning ? 'Round and round…' : 'Feeling lucky?'}</p>
			{/if}
		</div>
		<div class="flex justify-center">
			<button type="button" onclick={spin} disabled={busy || spinning || issue !== null} class="casino-btn casino-btn-pulse text-lg">
				{spinning ? 'Spinning…' : `Spin · ${formatMoney(bet)}`}
			</button>
		</div>
		<div class="casino-bulbs rounded-full"></div>
	</div>

	<div class="casino-panel p-4">
		<h3 class="text-xs font-black uppercase tracking-[0.2em] casino-neon-pink mb-3">Paytable · times the bet</h3>
		<div class="grid grid-cols-2 @lg:grid-cols-4 gap-x-6 gap-y-1.5 text-sm font-bold tabular-nums">
			{#each REEL.slice().reverse() as r (r.symbol)}
				<span><span class="tracking-widest">{r.glyph}{r.glyph}{r.glyph}</span> <span class="casino-neon-gold">{SLOT_TRIPLES[r.symbol]}×</span></span>
			{/each}
			<span>Two ★ <span class="casino-neon-gold">{SLOT_TWO_STARS}×</span></span>
			<span>One ★ <span class="casino-neon-gold">{SLOT_ONE_STAR}×</span></span>
		</div>
	</div>
</div>
