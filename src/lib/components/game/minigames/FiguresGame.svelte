<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import {
		FIGURES_TARGET,
		FIGURES_WRONG_COST,
		MINIGAME_SECONDS,
		figuresQuestion,
		type FiguresQuestion,
		type MiniGame
	} from '$lib/game/minigames';
	import { SECONDARY_BUTTON } from '../buttons';

	/**
	 * Quick sums or number puzzles against the clock: pick one of four answers
	 * (or press 1-4). Score: right answers, less FIGURES_WRONG_COST for each
	 * wrong one, of FIGURES_TARGET.
	 */
	let { game, onFinish }: { game: MiniGame; onFinish: (score: number) => void } = $props();

	const theme = game.theme ?? 'sums';

	let timeLeft = $state(MINIGAME_SECONDS);
	let right = $state(0);
	let wrong = $state(0);
	let question = $state<FiguresQuestion>(figuresQuestion(theme));
	let flash = $state<{ choice: number; correct: boolean } | null>(null);

	let tick: ReturnType<typeof setInterval> | null = null;
	let pause: ReturnType<typeof setTimeout> | null = null;
	let done = false;

	function finish() {
		if (done) return;
		done = true;
		onFinish(Math.max(0, Math.min(1, (right - wrong * FIGURES_WRONG_COST) / FIGURES_TARGET)));
	}

	function answer(choice: number) {
		if (flash || done) return;
		const correct = choice === question.answer;
		if (correct) right += 1;
		else wrong += 1;
		flash = { choice, correct };
		pause = setTimeout(() => {
			flash = null;
			question = figuresQuestion(theme);
		}, correct ? 250 : 700);
	}

	function onKey(e: KeyboardEvent) {
		const i = ['1', '2', '3', '4'].indexOf(e.key);
		if (i >= 0 && question.choices[i] !== undefined) answer(question.choices[i]);
	}

	onMount(() => {
		const startedAt = Date.now();
		tick = setInterval(() => {
			timeLeft = Math.max(0, MINIGAME_SECONDS - (Date.now() - startedAt) / 1000);
			if (timeLeft <= 0) finish();
		}, 100);
	});

	onDestroy(() => {
		if (tick) clearInterval(tick);
		if (pause) clearTimeout(pause);
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="flex items-center justify-between text-sm tabular-nums">
	<span class="text-[var(--text-secondary)]">
		{right} right{#if wrong > 0}<span class="text-[var(--text-muted)]"> · {wrong} wrong</span>{/if}
	</span>
	<span class="text-[var(--text-muted)]">{Math.ceil(timeLeft)} s</span>
</div>
<div class="h-1 rounded-full bg-[var(--bg-tertiary)] mt-2 overflow-hidden">
	<div class="h-full bg-[var(--accent-primary)]" style="width: {(timeLeft / MINIGAME_SECONDS) * 100}%"></div>
</div>

<p class="text-center text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-6 min-h-[2.5rem]" aria-live="polite">
	{question.prompt}
</p>

<div class="grid grid-cols-2 gap-2 mt-5">
	{#each question.choices as choice, i (choice)}
		<button
			type="button"
			onclick={() => answer(choice)}
			disabled={flash !== null}
			class="{SECONDARY_BUTTON} tabular-nums {flash && choice === question.answer
				? '!border-[var(--success)]'
				: flash?.choice === choice && !flash.correct
					? '!border-[var(--error)]'
					: ''}"
		>
			<span class="text-[var(--text-muted)] text-xs mr-1">{i + 1}</span>
			{question.prefix}{choice.toLocaleString('en-US')}
		</button>
	{/each}
</div>
