/**
 * Candlesticks for the money apps' charts (`CandleChart.svelte`): a run of
 * prices cut into buckets, each one candle (open, high, low, close). Shared
 * by Markets (hourly stock prices) and Hopium (meme coins by the minute).
 */
export interface Candle {
	/** When the bucket starts, as the chart shows it under the pointer. */
	label: string;
	open: number;
	high: number;
	low: number;
	close: number;
}

/**
 * Prices oldest first, cut into buckets of `size` points. Each candle opens
 * where the last one closed, so the chart has no gaps between them.
 */
export function toCandles(points: { label: string; value: number }[], size: number): Candle[] {
	const step = Math.max(1, Math.floor(size));
	const out: Candle[] = [];
	let previous: number | null = null;
	for (let i = 0; i < points.length; i += step) {
		const bucket = points.slice(i, i + step);
		const values = bucket.map((p) => p.value);
		const open: number = previous ?? values[0];
		const close = values[values.length - 1];
		out.push({ label: bucket[0].label, open, high: Math.max(open, ...values), low: Math.min(open, ...values), close });
		previous = close;
	}
	return out;
}

/** A bucket size that gives about `target` candles from `count` points. */
export function bucketFor(count: number, target = 40): number {
	return Math.max(1, Math.ceil(count / target));
}
