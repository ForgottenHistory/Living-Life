<script lang="ts">
	/**
	 * A small inline line chart of recent prices: green when it ends above
	 * where it started, red below (status colours), grey when flat.
	 */
	let { points, width = 160, height = 40 }: { points: number[]; width?: number; height?: number } = $props();

	const PAD = 2;

	let path = $derived.by(() => {
		if (points.length < 2) return '';
		const min = Math.min(...points);
		const max = Math.max(...points);
		const span = max - min || 1;
		return points
			.map((p, i) => {
				const x = PAD + (i / (points.length - 1)) * (width - PAD * 2);
				const y = PAD + (1 - (p - min) / span) * (height - PAD * 2);
				return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ');
	});

	let trend = $derived(points.length < 2 ? 0 : points[points.length - 1] - points[0]);
	let stroke = $derived(
		trend > 0 ? 'stroke-[var(--success)]' : trend < 0 ? 'stroke-[var(--error)]' : 'stroke-[var(--text-muted)]'
	);
</script>

<svg viewBox="0 0 {width} {height}" {width} {height} class="block max-w-full" aria-hidden="true">
	{#if path}
		<path d={path} fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" class={stroke} />
	{/if}
</svg>
