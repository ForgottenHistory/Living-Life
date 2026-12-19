<script lang="ts">
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import { SAVINGS_APY, rateLabel, savingsInterest, weekOf, weekStartDay } from '$lib/game/finance';
	import { CARD, HEADING, INPUT, LINK_BUTTON, dayWord, type MarketsData, type RunAction } from './shared';

	/**
	 * The savings account: what's in it, the interest it earns, and moving
	 * money between it and your cash. Takes no time.
	 */
	let { data, run, busy }: { data: MarketsData; run: RunAction; busy: string | null } = $props();

	let game = $derived(data.game);
	let amount = $state<number | null>(null);
	let value = $derived(amount !== null && Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0);
	let nextMonday = $derived(weekStartDay(weekOf(game.day) + 1));

	async function move(to: 'deposit' | 'withdraw') {
		const result = await run(`bank:${to}`, `/api/games/${game.id}/bank/${to}`, { amount: value });
		if (result) amount = null;
	}
</script>

<div class="space-y-7">
	<section class="text-center">
		<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Savings</p>
		<p class="text-4xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">{formatMoney(game.savings)}</p>
		<p class="text-sm text-[var(--text-secondary)] mt-2">
			{rateLabel(SAVINGS_APY)} a year, paid every Monday
			{#if game.savings > 0}
				<br /><span class="text-[var(--success)] tabular-nums">+{formatMoney(savingsInterest(game.savings))}</span>
				<span class="text-[var(--text-muted)]">{dayWord(nextMonday, game.day)}</span>
			{/if}
		</p>
	</section>

	<section class="{CARD} p-4 space-y-3">
		<label class="block">
			<span class="text-xs text-[var(--text-muted)]">Amount</span>
			<input type="number" min="0" step="1" bind:value={amount} placeholder="0" class={INPUT} />
		</label>
		<div class="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
			<button class={LINK_BUTTON} onclick={() => (amount = game.money)}>All cash {formatMoney(game.money)}</button>
			<button class={LINK_BUTTON} onclick={() => (amount = game.savings)}>All savings {formatMoney(game.savings)}</button>
		</div>
		<div class="grid grid-cols-2 gap-2">
			<button class={PRIMARY_BUTTON} disabled={busy !== null || value === 0 || value > game.money} onclick={() => move('deposit')}>
				{busy === 'bank:deposit' ? 'Saving…' : 'Save'}
			</button>
			<button class={SECONDARY_BUTTON} disabled={busy !== null || value === 0 || value > game.savings} onclick={() => move('withdraw')}>
				{busy === 'bank:withdraw' ? 'Taking out…' : 'Take out'}
			</button>
		</div>
	</section>

	<section>
		<h3 class={HEADING}>How it works</h3>
		<ul class="space-y-2 text-sm text-[var(--text-secondary)] list-disc pl-5">
			<li>Interest is paid on whatever is in the account each Monday morning.</li>
			<li>When your cash runs short, rent and credit payments are taken from savings, so you're not evicted with money in the bank.</li>
			<li>Fines and the casino tables only see the cash in your pocket.</li>
			<li>Moving money is instant and works from anywhere.</li>
		</ul>
	</section>
</div>
