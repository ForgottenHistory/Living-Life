<script lang="ts">
	import type { LockView } from '$lib/game/hacking';
	import { seeded } from '$lib/game/news';
	import { tick } from './sounds.svelte';

	/**
	 * A password: a memory dump with the candidates in it. Each wrong guess
	 * tells you how many of its letters are in the right place.
	 */
	let { lock, busy, onGuess }: { lock: Extract<LockView, { kind: 'password' }>; busy: boolean; onGuess: (word: string) => void } = $props();

	const JUNK = '!@#$%^&*(){}[]<>?/;:,.=+-_|~';
	let rows = $derived(
		lock.words.map((word) => {
			const rand = seeded('junk', word);
			const junk = (n: number) => Array.from({ length: n }, () => JUNK[Math.floor(rand() * JUNK.length)]).join('');
			const before = Math.floor(rand() * 7);
			return { word, address: `0x${(0x4000 + Math.floor(rand() * 0x9fff)).toString(16).toUpperCase()}`, before: junk(before), after: junk(8 - before) };
		})
	);
	const tried = (word: string) => lock.guesses.find((g) => g.word === word);
</script>

<div class="flex flex-wrap items-start justify-center gap-6">
	<div class="hack-panel p-3">
		{#each rows as row (row.word)}
			{@const guess = tried(row.word)}
			{@const out = lock.out.includes(row.word)}
			<div class="flex items-center gap-3 text-sm leading-7">
				<span class="hack-dim text-xs hidden sm:inline">{row.address}</span>
				<span class="whitespace-pre">
					<span class="text-[var(--hack-line)]">{row.before}</span><button
						type="button"
						disabled={busy || !!guess || out}
						onclick={() => {
							tick();
							onGuess(row.word);
						}}
						class="font-bold tracking-wider px-1 rounded {guess || out ? 'line-through hack-dim' : 'hack-green hover:bg-[var(--hack-green)] hover:text-[var(--hack-ink)]'}"
						>{row.word}</button
					><span class="text-[var(--hack-line)]">{row.after}</span>
				</span>
				{#if guess}<span class="text-xs hack-amber tabular-nums">{guess.hits}/{row.word.length}</span>{/if}
			</div>
		{/each}
	</div>
	<div class="space-y-5 max-w-60">
		<div>
			<p class="hack-heading mb-2">Guesses left</p>
			<div class="flex gap-1.5" aria-label="{lock.left} guesses left">
				{#each { length: lock.left }, i (i)}<span class="w-4 h-6 bg-[var(--hack-green)] rounded-sm"></span>{/each}
			</div>
		</div>
		<p class="text-xs hack-dim leading-relaxed">
			One of these is the password. A wrong guess shows how many letters are right <em>and</em> in the right place: the password shares exactly
			that many with it. Click one or type it.
		</p>
	</div>
</div>
