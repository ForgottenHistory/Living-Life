<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { REEL, SLOT_ONE_STAR, SLOT_TRIPLES, SLOT_TWO_STARS, betProblem, glyphOf, type SlotSymbol } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import { CARD, HEADING, FRAME_MS, SPIN_MS, gainClass, reducedMotion, signed, sleep, type Play } from './shared';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';

	/** Three reels, one line. */
	let { money, bet = $bindable(), busy, play }: { money: number; bet: number; busy: boolean; play: Play } = $props();

	let reels = $state<SlotSymbol[]>(['seven', 'seven', 'seven']);
	let spinning = $state(false);
	let result = $state<{ payout: number; net: number } | null>(null);
	let issue = $derived(betProblem('slots', bet, money));

	async function spin() {
		spinning = true;
		result = null;
		const request = play('slots', { bet });
		if (!reducedMotion()) {
			const until = performance.now() + SPIN_MS;
			while (performance.now() < until) {
				reels = [0, 1, 2].map(() => REEL[Math.floor(Math.random() * REEL.length)].symbol);
				await sleep(FRAME_MS);
			}
		}
		const done = await request;
		if (done) {
			reels = done.line;
			result = { payout: done.payout, net: done.net };
		}
		spinning = false;
	}
</script>

<div class="space-y-4">
	<BetPicker kind="slots" bind:bet {money} disabled={busy || spinning} />

	<div class="{CARD} p-5 space-y-5">
		<div class="flex justify-center gap-2 @md:gap-3">
			{#each reels as symbol, i (i)}
				<div
					class="w-20 h-24 @md:w-24 @md:h-28 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-secondary)] flex items-center justify-center text-4xl @md:text-5xl font-bold text-[var(--text-primary)] {spinning
						? 'opacity-60'
						: ''}"
				>
					{glyphOf(symbol)}
				</div>
			{/each}
		</div>
		<div class="text-center min-h-7">
			{#if result}
				<p class="text-lg font-semibold tabular-nums {gainClass(result.net)}">
					{result.payout > 0 ? `Pays ${formatMoney(result.payout)}` : 'Nothing'} · {signed(result.net)}
				</p>
			{/if}
		</div>
		<div class="flex justify-center">
			<button type="button" onclick={spin} disabled={busy || spinning || issue !== null} class={PRIMARY_BUTTON}>
				{spinning ? 'Spinning…' : `Spin · ${formatMoney(bet)}`}
			</button>
		</div>
	</div>

	<div class="{CARD} p-4">
		<h3 class={HEADING}>Pays (times the bet)</h3>
		<div class="grid grid-cols-2 @lg:grid-cols-4 gap-x-6 gap-y-1 text-sm tabular-nums text-[var(--text-secondary)]">
			{#each REEL.slice().reverse() as r (r.symbol)}
				<span>{r.glyph} {r.glyph} {r.glyph} · {SLOT_TRIPLES[r.symbol]}×</span>
			{/each}
			<span>Two ★ · {SLOT_TWO_STARS}×</span>
			<span>One ★ · {SLOT_ONE_STAR}×</span>
		</div>
	</div>
</div>
