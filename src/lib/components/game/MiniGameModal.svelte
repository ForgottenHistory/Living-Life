<script lang="ts">
	import {
		MINIGAME_XP_BONUS,
		MINIGAME_PERFORMANCE_BONUS,
		miniGamePerformance,
		type MiniGame
	} from '$lib/game/minigames';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from './buttons';
	import OrdersGame from './minigames/OrdersGame.svelte';
	import TimingGame from './minigames/TimingGame.svelte';
	import FiguresGame from './minigames/FiguresGame.svelte';

	/**
	 * A mini game before a shift, a training session or a class: what it is
	 * and what it's worth, then the round, then the score. `onDone` gets the
	 * score (0-1), or null when skipped or stopped, and the action goes ahead
	 * either way.
	 */
	let {
		game,
		reward,
		onDone
	}: {
		game: MiniGame;
		/** What a good score adds: shift performance, or experience. */
		reward: 'performance' | 'xp';
		onDone: (score: number | null) => void;
	} = $props();

	let stage = $state<'intro' | 'playing' | 'result'>('intro');
	let score = $state(0);

	let rewardLine = $derived(
		reward === 'performance'
			? `A sharp shift adds up to +${MINIGAME_PERFORMANCE_BONUS} performance.`
			: `A good round adds up to ${Math.round(MINIGAME_XP_BONUS * 100)}% more experience.`
	);
	let resultLine = $derived(
		reward === 'performance'
			? miniGamePerformance(score) > 0
				? `+${miniGamePerformance(score)} performance on top of the shift.`
				: 'No bonus this time.'
			: Math.round(MINIGAME_XP_BONUS * score * 100) > 0
				? `+${Math.round(MINIGAME_XP_BONUS * score * 100)}% experience from this session.`
				: 'No bonus this time.'
	);

	function finish(result: number) {
		score = result;
		stage = 'result';
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && stage === 'intro') onDone(null);
	}
</script>

<svelte:window onkeydown={onKey} />

<div class="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="minigame-title">
	<div class="bg-[var(--bg-secondary)] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[var(--border-primary)]">
		<h3 id="minigame-title" class="text-xl font-bold text-[var(--text-primary)]">{game.title}</h3>

		{#if stage === 'intro'}
			<p class="text-sm text-[var(--text-secondary)] mt-1">{game.howTo}</p>
			<p class="text-sm text-[var(--text-muted)] mt-3">{rewardLine} Skip it and things go as usual.</p>
			<div class="flex items-center gap-3 justify-end mt-6">
				<button type="button" onclick={() => onDone(null)} class={SECONDARY_BUTTON}>Skip</button>
				<button type="button" onclick={() => (stage = 'playing')} class={PRIMARY_BUTTON}>Play</button>
			</div>
		{:else if stage === 'playing'}
			<div class="mt-4">
				{#if game.kind === 'orders'}
					<OrdersGame {game} onFinish={finish} />
				{:else if game.kind === 'timing'}
					<TimingGame {game} onFinish={finish} />
				{:else}
					<FiguresGame {game} onFinish={finish} />
				{/if}
			</div>
			<div class="flex justify-end mt-5">
				<button
					type="button"
					onclick={() => onDone(null)}
					class="px-4 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl transition"
				>
					Stop and skip
				</button>
			</div>
		{:else}
			<p class="text-4xl font-bold text-[var(--text-primary)] tabular-nums mt-4">{Math.round(score * 100)}%</p>
			<p class="text-sm text-[var(--text-secondary)] mt-1">{resultLine}</p>
			<div class="flex justify-end mt-6">
				<button type="button" onclick={() => onDone(score)} class={PRIMARY_BUTTON}>Continue</button>
			</div>
		{/if}
	</div>
</div>
