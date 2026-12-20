<script lang="ts">
	/**
	 * Gold coins raining down over a win. Re-key it (`{#key}`) to play it
	 * again; hidden with reduced motion (app.css).
	 */
	let { count = 24 }: { count?: number } = $props();

	// svelte-ignore state_referenced_locally
	const coins = Array.from({ length: count }, () => ({
		left: Math.random() * 100,
		delay: Math.random() * 0.6,
		size: 0.9 + Math.random() * 0.8
	}));
</script>

<div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
	{#each coins as c, i (i)}
		<span class="casino-coin" style="left: {c.left}%; animation-delay: {c.delay}s; width: {c.size}rem; height: {c.size}rem"></span>
	{/each}
</div>
