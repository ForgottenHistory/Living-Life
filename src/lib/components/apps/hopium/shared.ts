import type { PageData } from '../../../../routes/apps/hopium/$types';
import { coinAt, mcapAt, type Coin } from '$lib/game/memecoins';

/** What Hopium gets: the /apps/hopium page's load, or /api/phone-app/hopium. */
export type HopiumData = Omit<PageData, 'user'>;

/** Runs an action on the server; the result, or null when it failed (the app shows why). */
export type RunAction = (key: string, url: string, body: object) => Promise<Record<string, unknown> | null>;

/** A coin with where it stands now, as the board and bags list it. */
export interface CoinRow {
	coin: Coin;
	mcap: number;
	/** Change over the last hour (or since launch, if younger). */
	change: number;
	/** The last couple of hours, for a sparkline. */
	spark: number[];
}

export function coinRow(gameId: number, coin: Coin, now: number): CoinRow {
	const mcap = mcapAt(gameId, coin, now) ?? coin.startMcap;
	const hourAgo = mcapAt(gameId, coin, Math.max(coin.launch, now - 60)) ?? mcap;
	const spark: number[] = [];
	const from = Math.max(coin.launch, now - 120);
	const step = Math.max(1, Math.floor((now - from) / 24));
	for (let t = from; t <= now; t += step) spark.push(mcapAt(gameId, coin, t) ?? mcap);
	spark.push(mcap);
	return { coin, mcap, change: mcap / hourAgo - 1, spark };
}

export function rowFor(gameId: number, coinId: number, now: number, cityName: string): CoinRow | null {
	const coin = coinAt(gameId, coinId, cityName);
	return coin ? coinRow(gameId, coin, now) : null;
}

/** Status colour for a gain or loss, grey when flat. */
export function gainClass(n: number): string {
	return n > 0 ? 'text-[var(--success)]' : n < 0 ? 'text-[var(--error)]' : 'text-[var(--text-muted)]';
}

/** "+12.3%" / "−98.1%", and "+1,240%" for the big ones. */
export function changeLabel(change: number): string {
	const pct = change * 100;
	const digits = Math.abs(pct) >= 100 ? 0 : 1;
	const text = Math.abs(pct).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
	return `${pct >= 0 ? '+' : '−'}${text}%`;
}
