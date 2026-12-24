<script lang="ts">
	import type { FightOutcome, FightView } from '$lib/server/services/fightService';
	import { durationLabel } from '$lib/game/clock';
	import { EXCHANGES_PER_ROUND, FIGHT_MINUTES, MOVES, ROUNDS, WIND_COST, type Move } from '$lib/game/fightclub';
	import { formatMoney } from '$lib/game/money';
	import { PRIMARY_BUTTON } from './buttons';

	/**
	 * A fight, one exchange at a time: both corners' health and wind, what the
	 * other one looks about to do, and your four moves (keys 1-4). The server
	 * throws every punch; this only shows it. When it's over, how it ended;
	 * `onDone` gets what the server said. Same shell as MiniGameModal.
	 */
	let {
		gameId,
		fight: started,
		onDone
	}: {
		gameId: number;
		fight: FightView;
		onDone: (result: { outcome: FightOutcome | null; passedOut: number | null }) => void;
	} = $props();

	let fight = $state<FightView>(started);
	let outcome = $state<FightOutcome | null>(null);
	let passedOut = $state<number | null>(null);
	let waiting = $state(false);
	let problem = $state<string | null>(null);

	let last = $derived(fight.log.at(-1) ?? null);
	let inRound = $derived(fight.exchanges % EXCHANGES_PER_ROUND);
	let betweenRounds = $derived(fight.exchanges > 0 && inRound === 0 && !fight.result);

	async function send(path: 'move' | 'quit', body: object = {}) {
		if (waiting || outcome) return;
		waiting = true;
		problem = null;
		try {
			const response = await fetch(`/api/games/${gameId}/fight/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				problem = result.error ?? 'Something went wrong';
				return;
			}
			fight = result.fight;
			outcome = result.outcome;
			passedOut = result.passedOut;
		} catch {
			problem = 'Network error. Please try again.';
		} finally {
			waiting = false;
		}
	}

	// Do here blurs what's behind it, which would trap a fixed dialog inside it
	function toBody(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const throwMove = (move: Move) => send('move', { move });

	function towel() {
		if (confirm(`Throw in the towel? It counts as a loss${fight.bet > 0 ? `, and your ${formatMoney(fight.bet)} is gone` : ''}.`)) send('quit');
	}

	function onKey(e: KeyboardEvent) {
		if (outcome || e.repeat) return;
		const move = MOVES[Number(e.key) - 1];
		if (move) throwMove(move.id);
	}

	function windLabel(move: Move): string {
		const cost = WIND_COST[move];
		return cost < 0 ? `+${-cost} wind` : `−${cost} wind`;
	}
</script>

<svelte:window onkeydown={onKey} />

{#snippet corner(name: string, detail: string, c: FightView['you'], hurt: number, right: boolean)}
	<div class="min-w-0 flex-1 {right ? 'text-right' : ''}">
		<p class="font-semibold text-[var(--text-primary)] truncate">{name}</p>
		<p class="text-xs text-[var(--text-muted)] truncate">{detail}</p>
		{#each [{ label: 'Health', value: c.health, max: c.maxHealth, fill: c.health / c.maxHealth > 0.3 ? 'bg-[var(--success)]' : 'bg-[var(--error)]', height: 'h-3' }, { label: 'Wind', value: c.wind, max: c.maxWind, fill: 'bg-[var(--accent-secondary)]', height: 'h-1.5' }] as bar (bar.label)}
			<div class="flex items-baseline justify-between text-xs text-[var(--text-secondary)] mt-2 tabular-nums {right ? 'flex-row-reverse' : ''}">
				<span>{bar.label}</span>
				<span>{bar.value}</span>
			</div>
			<div
				class="mt-1 {bar.height} rounded-full bg-[var(--bg-tertiary)] overflow-hidden flex {right ? 'justify-end' : ''}"
				role="meter"
				aria-label="{name}: {bar.label.toLowerCase()}"
				aria-valuemin={0}
				aria-valuemax={bar.max}
				aria-valuenow={bar.value}
			>
				<div class="h-full rounded-full transition-[width] duration-300 {bar.fill}" style="width: {(bar.value / bar.max) * 100}%"></div>
			</div>
		{/each}
		<!-- Always there, so the hit doesn't push the fight around -->
		<p class="h-6 mt-1 text-lg font-bold text-[var(--error)] tabular-nums">
			{#key fight.exchanges}{#if hurt > 0}<span class="hit inline-block">−{hurt}</span>{/if}{/key}
		</p>
	</div>
{/snippet}

<div use:toBody class="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="fight-title">
	<div class="bg-[var(--bg-secondary)] rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-[var(--border-primary)] max-h-[92vh] overflow-y-auto animate-slide-up">
		<div class="flex items-start justify-between gap-4">
			<div>
				<h3 id="fight-title" class="text-xl font-bold text-[var(--text-primary)] tabular-nums">
					{outcome ? outcome.title : `Round ${fight.round} of ${ROUNDS}`}
				</h3>
				<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
					{formatMoney(fight.purse)} purse{fight.bet > 0 ? ` · ${formatMoney(fight.bet)} on yourself at ${fight.odds.toFixed(2)}` : ''}
				</p>
			</div>
			{#if !outcome}
				<div class="flex gap-1.5 pt-2" aria-label="{EXCHANGES_PER_ROUND - inRound} exchanges left this round" role="img">
					{#each { length: EXCHANGES_PER_ROUND }, i (i)}
						<span class="w-2 h-2 rounded-full {i < inRound ? 'bg-[var(--accent-primary)]' : 'bg-[var(--border-secondary)]'}"></span>
					{/each}
				</div>
			{/if}
		</div>

		<div class="flex gap-8 mt-5">
			{@render corner('You', 'Your corner', fight.you, last?.taken ?? 0, false)}
			{@render corner(fight.fighter.name, 'Their corner', fight.them, last?.dealt ?? 0, true)}
		</div>

		<p class="min-h-6 mt-2 text-sm text-center text-[var(--text-secondary)]" aria-live="polite">
			{last ? last.text : fight.fighter.blurb}{betweenRounds ? ' The bell. You both get your breath back.' : ''}
		</p>

		{#if outcome}
			<div class="mt-4 pt-4 border-t border-[var(--border-primary)]">
				<p class="text-[var(--text-primary)] leading-relaxed">{outcome.text}</p>
				<p class="text-sm text-[var(--text-secondary)] mt-2 tabular-nums">
					{#if outcome.delta !== 0}
						<span class={outcome.delta > 0 ? 'text-[var(--success)]' : 'text-[var(--error)]'}>{outcome.delta > 0 ? '+' : '−'}{formatMoney(Math.abs(outcome.delta))}</span> ·
					{/if}
					+{outcome.xp} fighting experience{outcome.levelUp ? `, level ${outcome.levelUp}!` : ''} · {durationLabel(FIGHT_MINUTES)} passed
				</p>
				<div class="flex justify-end mt-6">
					<button type="button" onclick={() => onDone({ outcome, passedOut })} class={PRIMARY_BUTTON}>Climb out</button>
				</div>
			</div>
		{:else}
			<div class="mt-3 px-4 py-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-primary)] text-center">
				<p class="text-lg font-semibold text-[var(--text-primary)]">{fight.tell.text}</p>
				<p class="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
					Looks like a {MOVES.find((m) => m.id === fight.tell.move)?.label.toLowerCase()} · you read them right {Math.round(fight.read * 100)}% of the time
				</p>
			</div>

			{#if problem}
				<p class="mt-3 text-sm text-[var(--error)]" role="alert">{problem}</p>
			{/if}

			<div class="grid grid-cols-2 gap-3 mt-3">
				{#each MOVES as move, i (move.id)}
					<button
						type="button"
						onclick={() => throwMove(move.id)}
						disabled={waiting}
						class="px-4 py-3 text-left rounded-xl border border-[var(--border-primary)] bg-[var(--bg-tertiary)] hover:border-[var(--accent-primary)] disabled:cursor-wait transition"
					>
						<span class="flex items-baseline justify-between gap-2">
							<span class="font-semibold text-[var(--text-primary)]"><span class="text-xs font-normal text-[var(--text-muted)] mr-1.5">{i + 1}</span>{move.label}</span>
							<span class="text-xs tabular-nums whitespace-nowrap {WIND_COST[move.id] > fight.you.wind ? 'text-[var(--error)]' : 'text-[var(--text-muted)]'}">
								{WIND_COST[move.id] > fight.you.wind ? 'Winded' : windLabel(move.id)}
							</span>
						</span>
						<span class="block text-xs text-[var(--text-secondary)] mt-1">{move.blurb}</span>
					</button>
				{/each}
			</div>
			<div class="flex justify-end mt-4">
				<button
					type="button"
					onclick={towel}
					disabled={waiting}
					class="px-4 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl transition"
				>
					Throw in the towel
				</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.hit {
		animation: hit 0.35s ease-out;
	}
	@keyframes hit {
		from {
			transform: scale(1.8);
			opacity: 0;
		}
		to {
			transform: scale(1);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.hit {
			animation: none;
		}
	}
</style>
