/**
 * Line or candles: the money apps' chart style, one choice for Markets and
 * Hopium, remembered in localStorage (`chartStyle`).
 */
export type ChartStyle = 'line' | 'candles';

const KEY = 'chartStyle';

function load(): ChartStyle {
	if (typeof localStorage === 'undefined') return 'line';
	return localStorage.getItem(KEY) === 'candles' ? 'candles' : 'line';
}

export const chartStyle = $state<{ value: ChartStyle }>({ value: load() });

export function setChartStyle(next: ChartStyle) {
	chartStyle.value = next;
	if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, next);
}
