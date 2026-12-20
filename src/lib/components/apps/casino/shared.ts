import type { CasinoGame } from '$lib/game/casino';
import type { casinoData } from '$lib/server/phoneData';
import type { BlackjackView, CasinoTally, MinesView, RocketView } from '$lib/server/services/casinoService';
import type { CasinoRound } from '$lib/server/db/schema';

export { CARD, HEADING, gainClass, signed } from '../markets/shared';

/** What the casino app gets: the /casino page's load, or /api/phone-app/casino. */
export type CasinoData = Awaited<ReturnType<typeof casinoData>>;
export type Hand = BlackjackView;
export type Board = MinesView;
export type Rocket = RocketView;
export type Round = CasinoRound;
export type Tally = CasinoTally;

/**
 * Plays a round on the server (`/api/games/[gameId]/casino/<path>`): the
 * result, or null when it was refused (the app shows why).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Play = (path: string, body?: object, hold?: boolean) => Promise<any | null>;

/** Takes in a result the app fetched itself (the rocket's watch): the life, the round, the board. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Apply = (result: any) => void;

/** A choice chip or tab, picked or not (the Markets tabs' look). */
export function pickClass(picked: boolean): string {
	return picked
		? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
		: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--border-primary)]';
}

/** The pause between reel frames, and how long each animation runs. */
export const FRAME_MS = 70;
export const SPIN_MS = 900;
export const WHEEL_MS = 1400;

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Each game's neon colour (its tile, its rows in history). */
export const GAME_NEON: Record<CasinoGame, string> = {
	slots: 'casino-neon-pink',
	roulette: 'casino-neon-cyan',
	blackjack: 'casino-neon-green',
	mines: 'casino-neon-gold',
	crash: 'casino-neon-red'
};

/** A gain or loss in neon: green up, red down, dim when flat. */
export function neonGain(n: number): string {
	return n > 0 ? 'casino-neon-green' : n < 0 ? 'casino-neon-red' : 'text-[var(--casino-text-dim)]';
}
