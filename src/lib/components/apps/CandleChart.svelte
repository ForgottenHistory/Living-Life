<script lang="ts">
	import type { Candle } from '$lib/game/candles';

	/**
	 * A candlestick chart for the money apps (a stock in Markets, a coin in
	 * Hopium), the candle twin of `PriceChart`: each candle green when it
	 * closed above its open, red below (status colours), with its wick from
	 * low to high, and a crosshair reading out the candle under the pointer.
	 * Scales to its container's width.
	 */
	let {
		candles,
		format,
		height = 180,
		baseline = null
	}: {
		/** Oldest first (`toCandles` in `$lib/game/candles.ts`). */
		candles: Candle[];
		/** How a price reads: "$41.84". */
		format: (value: number) => string;
		height?: number;
		/** A dashed reference line (e.g. what you paid). */
		baseline?: { value: number; label: string } | null;
	} = $props();

	const WIDTH = 600;
	const PAD_Y = 12;
	/** How much of its slot a candle's body fills. */
	const BODY_SHARE = 0.64;

	let hover = $state<number | null>(null);
	let svg = $state<SVGSVGElement | null>(null);

	let range = $derived.by(() => {
		const values = candles.flatMap((c) => [c.high, c.low]);
		if (baseline) values.push(baseline.value);
		const min = Math.min(...values);
		const max = Math.max(...values);
		const span = max - min || Math.abs(max) * 0.01 || 1;
		return { min: min - span * 0.05, max: max + span * 0.05 };
	});

	let slot = $derived(WIDTH / Math.max(1, candles.length));
	function cx(i: number): number {
		return slot * (i + 0.5);
	}
	function y(value: number): number {
		return PAD_Y + (1 - (value - range.min) / (range.max - range.min)) * (height - PAD_Y * 2);
	}
	function tone(c: Candle): string {
		return c.close > c.open ? 'var(--success)' : c.close < c.open ? 'var(--error)' : 'var(--text-muted)';
	}

	function move(event: PointerEvent) {
		if (!svg || candles.length === 0) return;
		const box = svg.getBoundingClientRect();
		const share = Math.max(0, Math.min(0.9999, (event.clientX - box.left) / box.width));
		hover = Math.floor(share * candles.length);
	}

	let shown = $derived(hover !== null ? candles[hover] : null);
</script>

<div class="relative select-none">
	<div class="h-10 mb-1">
		{#if shown}
			<p class="text-xs text-[var(--text-primary)] tabular-nums">
				<span class="text-[var(--text-muted)]">O</span> {format(shown.open)}
				<span class="text-[var(--text-muted)] ml-1">H</span> {format(shown.high)}
				<span class="text-[var(--text-muted)] ml-1">L</span> {format(shown.low)}
				<span class="text-[var(--text-muted)] ml-1">C</span> <span style="color: {tone(shown)}">{format(shown.close)}</span>
			</p>
			<p class="text-xs text-[var(--text-muted)] tabular-nums">{shown.label}</p>
		{:else if candles.length > 0}
			<p class="text-xs text-[var(--text-muted)] pt-1">Touch or hover a candle for its open, high, low and close</p>
		{/if}
	</div>
	<svg
		bind:this={svg}
		viewBox="0 0 {WIDTH} {height}"
		preserveAspectRatio="none"
		class="block w-full touch-none cursor-crosshair"
		style="height: {height}px"
		role="img"
		aria-label="Candlestick chart of {candles.length} candles, closing at {candles.length ? format(candles[candles.length - 1].close) : ''}"
		onpointermove={move}
		onpointerdown={move}
		onpointerleave={() => (hover = null)}
	>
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
		{#if hover !== null}
			<rect x={slot * hover} y="0" width={slot} height={height} fill="var(--text-primary)" opacity="0.06" />
		{/if}
		{#each candles as c, i (i)}
			{@const top = y(Math.max(c.open, c.close))}
			{@const bottom = y(Math.min(c.open, c.close))}
			<line x1={cx(i)} x2={cx(i)} y1={y(c.high)} y2={y(c.low)} stroke={tone(c)} stroke-width="1" vector-effect="non-scaling-stroke" />
			<rect
				x={cx(i) - (slot * BODY_SHARE) / 2}
				y={top}
				width={slot * BODY_SHARE}
				height={Math.max(1, bottom - top)}
				fill={tone(c)}
			/>
		{/each}
	</svg>
	{#if baseline}
		<p class="mt-1 text-[0.65rem] text-[var(--text-muted)]">- - - {baseline.label} {format(baseline.value)}</p>
	{/if}
</div>
