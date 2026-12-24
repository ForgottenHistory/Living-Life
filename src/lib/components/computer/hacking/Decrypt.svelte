<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Text that arrives as noise and settles into words, left to right. With
	 * `running` off it's plain text; with `endless` it stays noise (a file
	 * that's still being decrypted).
	 */
	let { text, ms = 1100, endless = false }: { text: string; ms?: number; endless?: boolean } = $props();

	const NOISE = '01<>/\\|#$%&*+=?ABCDEF░▒▓';
	const noise = (s: string) => s.replace(/\S/g, () => NOISE[Math.floor(Math.random() * NOISE.length)]);

	// svelte-ignore state_referenced_locally
	let shown = $state(noise(text));

	onMount(() => {
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (still && !endless) {
			shown = text;
			return;
		}
		const started = performance.now();
		const timer = setInterval(
			() => {
				const at = endless ? 0 : Math.floor(((performance.now() - started) / ms) * text.length);
				shown = text.slice(0, at) + noise(text.slice(at));
				if (at >= text.length && !endless) clearInterval(timer);
			},
			still ? 1000 : 45
		);
		return () => clearInterval(timer);
	});
</script>

<span class="whitespace-pre-wrap break-words" aria-hidden="true">{shown}</span><span class="sr-only">{endless ? 'Decrypting' : text}</span>
