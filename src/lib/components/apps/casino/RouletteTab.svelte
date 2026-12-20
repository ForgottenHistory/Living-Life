<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { ROULETTE_NUMBERS, betProblem, rouletteBetLabel, rouletteColour, type RouletteBet } from '$lib/game/casino';
	import BetPicker from './BetPicker.svelte';
	import { CARD, FRAME_MS, WHEEL_MS, pickClass, gainClass, reducedMotion, signed, sleep, type Play } from './shared';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';

	/** European wheel, one bet a spin. */
	let { money, bet = $bindable(), busy, play }: { money: number; bet: number; busy: boolean; play: Play } = $props();

	let pickKind = $state<RouletteBet['kind']>('red');
	let pickDozen = $state<1 | 2 | 3>(1);
	let pickNumber = $state(17);
	let pick = $derived<RouletteBet>(
		pickKind === 'dozen' ? { kind: 'dozen', dozen: pickDozen } : pickKind === 'number' ? { kind: 'number', number: pickNumber } : { kind: pickKind }
	);
	let wheel = $state<number | null>(null);
	let spinning = $state(false);
	let result = $state<{ won: boolean; payout: number; net: number } | null>(null);
	let issue = $derived(betProblem('roulette', bet, money));

	const PICKS: { kind: RouletteBet['kind']; label: string; pays: string }[] = [
		{ kind: 'red', label: 'Red', pays: '1:1' },
		{ kind: 'black', label: 'Black', pays: '1:1' },
		{ kind: 'odd', label: 'Odd', pays: '1:1' },
		{ kind: 'even', label: 'Even', pays: '1:1' },
		{ kind: 'dozen', label: 'Dozen', pays: '2:1' },
		{ kind: 'number', label: 'Number', pays: '35:1' }
	];
	const DOZENS = [1, 2, 3] as const;
	const POCKET: Record<'red' | 'black' | 'green', string> = {
		red: 'bg-[var(--error)] text-[var(--text-primary)]',
		black: 'bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-secondary)]',
		green: 'bg-[var(--success)] text-[var(--on-accent)]'
	};

	async function spin() {
		spinning = true;
		result = null;
		const request = play('roulette', { bet, pick });
		if (!reducedMotion()) {
			const until = performance.now() + WHEEL_MS;
			let delay = FRAME_MS;
			while (performance.now() < until) {
				wheel = Math.floor(Math.random() * ROULETTE_NUMBERS);
				await sleep(delay);
				delay *= 1.08;
			}
		}
		const done = await request;
		if (done) {
			wheel = done.number;
			result = { won: done.won, payout: done.payout, net: done.net };
		} else wheel = null;
		spinning = false;
	}
</script>

<div class="space-y-4">
	<BetPicker kind="roulette" bind:bet {money} disabled={busy || spinning} />

	<div class="{CARD} p-5 space-y-5">
		<div class="flex justify-center">
			<div
				class="w-28 h-28 rounded-full flex items-center justify-center text-4xl font-bold tabular-nums {wheel === null
					? 'bg-[var(--bg-tertiary)] text-[var(--text-muted)] border border-[var(--border-secondary)]'
					: POCKET[rouletteColour(wheel)]}"
			>
				{wheel ?? '–'}
			</div>
		</div>
		<div class="text-center min-h-7">
			{#if result && wheel !== null}
				<p class="text-lg font-semibold tabular-nums {gainClass(result.net)}">
					{wheel}
					{rouletteColour(wheel)} · {result.won ? `Pays ${formatMoney(result.payout)}` : 'Lost'} · {signed(result.net)}
				</p>
			{/if}
		</div>
		<div class="grid grid-cols-3 gap-2">
			{#each PICKS as p (p.kind)}
				<button
					type="button"
					onclick={() => (pickKind = p.kind)}
					disabled={busy || spinning}
					class="px-2 py-2 rounded-xl text-sm font-medium transition {pickClass(pickKind === p.kind)}"
				>
					{p.label} <span class="text-xs opacity-70">{p.pays}</span>
				</button>
			{/each}
		</div>
		{#if pickKind === 'dozen'}
			<div class="grid grid-cols-3 gap-2">
				{#each DOZENS as d (d)}
					<button
						type="button"
						onclick={() => (pickDozen = d)}
						disabled={busy || spinning}
						class="px-2 py-2 rounded-xl text-sm tabular-nums transition {pickClass(pickDozen === d)}"
					>
						{(d - 1) * 12 + 1}–{d * 12}
					</button>
				{/each}
			</div>
		{:else if pickKind === 'number'}
			<div class="flex items-center gap-2 justify-center text-sm text-[var(--text-secondary)]">
				<label for="roulette-number">Number (0–{ROULETTE_NUMBERS - 1})</label>
				<input
					id="roulette-number"
					type="number"
					min="0"
					max={ROULETTE_NUMBERS - 1}
					step="1"
					bind:value={pickNumber}
					class="w-20 px-2 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] tabular-nums"
				/>
			</div>
		{/if}
		<div class="flex justify-center">
			<button type="button" onclick={spin} disabled={busy || spinning || issue !== null} class={PRIMARY_BUTTON}>
				{spinning ? 'Spinning…' : `Spin · ${formatMoney(bet)} on ${rouletteBetLabel(pick)}`}
			</button>
		</div>
	</div>
</div>
