<script lang="ts">
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { formatMoney } from '$lib/game/money';
	import {
		COLLECTIONS_AFTER,
		CREDIT_TIERS,
		LATE_FEE,
		MIN_PAYMENT_FLOOR,
		MIN_PAYMENT_RATE,
		SCORE_MAX,
		SCORE_MIN,
		creditReport,
		minimumPayment,
		rateLabel,
		weekOf,
		weekStartDay
	} from '$lib/game/finance';
	import { CARD, HEADING, INPUT, LINK_BUTTON, dayWord, type MarketsData, type RunAction } from './shared';

	/**
	 * Your credit score (what's behind it, and the tiers) and the credit line
	 * it buys you: borrow, repay, and the weekly payment. Takes no time.
	 */
	let { data, run, busy }: { data: MarketsData; run: RunAction; busy: string | null } = $props();

	let game = $derived(data.game);
	let report = $derived(creditReport(game));
	let amount = $state<number | null>(null);
	let value = $derived(amount !== null && Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0);
	let nextMonday = $derived(weekStartDay(weekOf(game.day) + 1));
	let due = $derived(minimumPayment(game.loanBalance * (1 + report.weeklyRate)));
	let scoreShare = $derived((report.score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN));

	async function act(what: 'borrow' | 'repay') {
		const result = await run(`credit:${what}`, `/api/games/${game.id}/credit/${what}`, { amount: value });
		if (result) amount = null;
	}
</script>

<div class="space-y-7">
	<section class="text-center">
		<p class="text-[0.7rem] uppercase tracking-[0.15em] text-[var(--text-muted)]">Credit score</p>
		<p class="text-5xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">{report.score}</p>
		<p class="text-sm text-[var(--text-secondary)] mt-1">{report.tier.label}</p>
		<!-- The scale, with each tier marked -->
		<div class="relative mt-4 h-2 rounded-full bg-[var(--bg-tertiary)]">
			<div class="absolute inset-y-0 left-0 rounded-full bg-[var(--text-secondary)]" style="width: {scoreShare * 100}%"></div>
			{#each CREDIT_TIERS.slice(1) as t (t.id)}
				<span class="absolute top-0 bottom-0 w-px bg-[var(--bg-primary)]" style="left: {((t.from - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * 100}%"></span>
			{/each}
		</div>
		<div class="flex justify-between text-[0.65rem] text-[var(--text-muted)] mt-1 tabular-nums">
			<span>{SCORE_MIN}</span><span>{SCORE_MAX}</span>
		</div>
	</section>

	<section>
		<h3 class={HEADING}>What's behind it</h3>
		<div class="{CARD} divide-y divide-[var(--border-primary)]">
			{#each report.factors as f (f.label)}
				<div class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
					<span class="text-[var(--text-secondary)]">{f.label}</span>
					<span class="tabular-nums {f.label === 'Starting score' ? 'text-[var(--text-primary)]' : f.points >= 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}">
						{f.label === 'Starting score' ? f.points : `${f.points >= 0 ? '+' : '−'}${Math.abs(f.points)}`}
					</span>
				</div>
			{/each}
		</div>
		<p class="text-xs text-[var(--text-muted)] mt-2">
			Rent paid on time and credit payments made build it; missed ones, debt, a record or no address pull it down.
		</p>
	</section>

	<section>
		<h3 class={HEADING}>Credit line</h3>
		<div class="{CARD} grid grid-cols-2 gap-px bg-[var(--border-primary)] overflow-hidden">
			{#each [
				['You owe', formatMoney(game.loanBalance)],
				['Available', formatMoney(report.available)],
				['Limit', formatMoney(report.limit)],
				['Interest', `${rateLabel(report.tier.apr)} a year`]
			] as [label, text] (label)}
				<div class="bg-[var(--bg-secondary)] px-4 py-3">
					<p class="text-[0.7rem] text-[var(--text-muted)]">{label}</p>
					<p class="text-sm text-[var(--text-primary)] tabular-nums">{text}</p>
				</div>
			{/each}
		</div>

		{#if game.loanMissed > 0}
			<div class="mt-3 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm">
				{game.loanMissed} {game.loanMissed === 1 ? 'payment' : 'payments'} missed. Pay at least {formatMoney(minimumPayment(game.loanBalance))} to get back on track;
				{COLLECTIONS_AFTER - game.loanMissed} more and it goes to collections.
			</div>
		{:else if game.loanBalance > 0}
			<p class="text-sm text-[var(--text-secondary)] mt-3">
				Next payment {dayWord(nextMonday, game.day)}: at least <span class="tabular-nums">{formatMoney(due)}</span>, taken from cash (then savings).
			</p>
		{/if}

		<div class="{CARD} p-4 space-y-3 mt-3">
			<label class="block">
				<span class="text-xs text-[var(--text-muted)]">Amount</span>
				<input type="number" min="0" step="1" bind:value={amount} placeholder="0" class={INPUT} />
			</label>
			<div class="flex items-center justify-between text-xs text-[var(--text-muted)] tabular-nums">
				<button class={LINK_BUTTON} onclick={() => (amount = report.available)}>Up to {formatMoney(report.available)}</button>
				{#if game.loanBalance > 0}
					<button class={LINK_BUTTON} onclick={() => (amount = Math.min(game.loanBalance, game.money))}>Pay off {formatMoney(game.loanBalance)}</button>
				{/if}
			</div>
			<div class="grid grid-cols-2 gap-2">
				<button
					class={SECONDARY_BUTTON}
					disabled={busy !== null || value === 0 || value > report.available || game.loanMissed > 0}
					onclick={() => act('borrow')}
				>
					{busy === 'credit:borrow' ? 'Borrowing…' : 'Borrow'}
				</button>
				<button
					class={PRIMARY_BUTTON}
					disabled={busy !== null || value === 0 || game.loanBalance <= 0 || value > game.money}
					onclick={() => act('repay')}
				>
					{busy === 'credit:repay' ? 'Paying…' : 'Repay'}
				</button>
			</div>
		</div>
		<p class="text-xs text-[var(--text-muted)] mt-2">
			Interest is charged every Monday on what you owe, then {Math.round(MIN_PAYMENT_RATE * 100)}% of it (at least {formatMoney(MIN_PAYMENT_FLOOR)}) is due.
			Miss it and it's a {formatMoney(LATE_FEE)} fee and a dent in your score.
		</p>
	</section>

	<section>
		<h3 class={HEADING}>Tiers</h3>
		<div class="{CARD} divide-y divide-[var(--border-primary)]">
			{#each [...CREDIT_TIERS].reverse() as t (t.id)}
				<div class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm {t.id === report.tier.id ? 'bg-[var(--bg-tertiary)]' : ''}">
					<span class={t.id === report.tier.id ? 'text-[var(--text-primary)] font-medium' : 'text-[var(--text-secondary)]'}>
						{t.label} <span class="text-xs text-[var(--text-muted)] tabular-nums">{t.from}+</span>
					</span>
					<span class="text-xs text-[var(--text-muted)] tabular-nums">{rateLabel(t.apr)} · from {formatMoney(t.baseLimit)}</span>
				</div>
			{/each}
		</div>
	</section>
</div>
