<script lang="ts">
	/**
	 * A line chart for the money app (a stock's price, your net worth): one
	 * 2px line over a faint fill, green when it ends above where it started,
	 * red below (status colours, as `Sparkline`), and a crosshair with the
	 * value and its label under the pointer. Scales to its container's width.
	 */
	let {
		points,
		format,
		height = 180,
		baseline = null
	}: {
		/** Oldest first; `label` is when (shown under the pointer). */
		points: { label: string; value: number }[];
		/** How a value reads: "$41.84". */
		format: (value: number) => string;
		height?: number;
		/** A dashed reference line (e.g. what you paid, today's open). */
		baseline?: { value: number; label: string } | null;
	} = $props();

	const WIDTH = 600;
	const PAD_Y = 12;

	let hover = $state<number | null>(null);
	let svg = $state<SVGSVGElement | null>(null);

	let range = $derived.by(() => {
		const values = points.map((p) => p.value);
		if (baseline) values.push(baseline.value);
		const min = Math.min(...values);
		const max = Math.max(...values);
		const span = max - min || Math.abs(max) * 0.01 || 1;
		return { min: min - span * 0.05, max: max + span * 0.05 };
	});

	function x(i: number): number {
		return points.length < 2 ? WIDTH / 2 : (i / (points.length - 1)) * WIDTH;
	}
	function y(value: number): number {
		return PAD_Y + (1 - (value - range.min) / (range.max - range.min)) * (height - PAD_Y * 2);
	}

	let line = $derived(points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' '));
	let area = $derived(points.length < 2 ? '' : `${line} L${WIDTH},${height} L0,${height} Z`);
	let trend = $derived(points.length < 2 ? 0 : points[points.length - 1].value - points[0].value);
	let tone = $derived(trend > 0 ? 'var(--success)' : trend < 0 ? 'var(--error)' : 'var(--text-muted)');

	function move(event: PointerEvent) {
		if (!svg || points.length === 0) return;
		const box = svg.getBoundingClientRect();
		const share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
		hover = Math.round(share * (points.length - 1));
	}

	let shown = $derived(hover !== null ? points[hover] : null);
</script>

<div class="relative select-none">
	<div class="h-10 mb-1">
		{#if shown}
			<p class="text-sm font-semibold text-[var(--text-primary)] tabular-nums">{format(shown.value)}</p>
			<p class="text-xs text-[var(--text-muted)] tabular-nums">{shown.label}</p>
		{:else if points.length > 0}
			<p class="text-xs text-[var(--text-muted)] pt-1">Touch or hover the chart for a value</p>
		{/if}
	</div>
	<svg
		bind:this={svg}
		viewBox="0 0 {WIDTH} {height}"
		preserveAspectRatio="none"
		class="block w-full touch-none cursor-crosshair"
		style="height: {height}px"
		role="img"
		aria-label="Chart of {points.length} values from {points[0] ? format(points[0].value) : ''} to {points.length
			? format(points[points.length - 1].value)
			: ''}"
		onpointermove={move}
		onpointerdown={move}
		onpointerleave={() => (hover = null)}
	>
		<defs>
			<linearGradient id="price-chart-fill" x1="0" x2="0" y1="0" y2="1">
				<stop offset="0%" stop-color={tone} stop-opacity="0.22" />
				<stop offset="100%" stop-color={tone} stop-opacity="0" />
			</linearGradient>
		</defs>
		{#if baseline}
			<line
				x1="0"
				x2={WIDTH}
				y1={y(baseline.value)}
				y2={y(baseline.value)}
				stroke="var(--text-muted)"
				stroke-width="1"
				stroke-dasharray="4 4"
				vector-effect="non-scaling-stroke"
			/>
		{/if}
		{#if area}
			<path d={area} fill="url(#price-chart-fill)" />
		{/if}
		<path d={line} fill="none" stroke={tone} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
		{#if hover !== null && shown}
			<line x1={x(hover)} x2={x(hover)} y1="0" y2={height} stroke="var(--text-secondary)" stroke-width="1" vector-effect="non-scaling-stroke" />
		{/if}
	</svg>
	{#if hover !== null && shown}
		<!-- The marker as HTML, so it stays round while the SVG stretches -->
		<span
			class="pointer-events-none absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full border-2 border-[var(--bg-primary)]"
			style="left: {(x(hover) / WIDTH) * 100}%; top: {44 + y(shown.value)}px; background: {tone}"
		></span>
	{/if}
	{#if baseline}
		<p class="mt-1 text-[0.65rem] text-[var(--text-muted)]">- - - {baseline.label} {format(baseline.value)}</p>
	{/if}
</div>
