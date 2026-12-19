import { getContext, setContext } from 'svelte';
import type { MiniGame } from '$lib/game/minigames';

/**
 * What the city page lends the panels inside it (HousingPanel and the rest):
 * its action runners, so every panel shares the one busy flag, the notices,
 * the error box and the time-passing screen. Set by /city's page.
 */
export interface CityActions {
	/** POST to `url`; refreshes the page data. Null on failure (the error is shown). */
	act: (key: string, url: string, body?: object) => Promise<any | null>;
	/** Like act, under the time-passing screen: for anything that moves the clock. */
	passTime: (
		key: string,
		label: string,
		place: string,
		url: string,
		options?: { body?: object; withTime?: boolean }
	) => Promise<any | null>;
	/** The running action's key, or null. */
	busy: () => string | null;
	/** The notice line over Do here. */
	setNotice: (text: string | null) => void;
	/** "You passed out…" for a result that says so, else null. */
	passedOutNotice: (result: { passedOut?: number | null } | null) => string | null;
	/**
	 * Offer a mini game before an action (MiniGameModal): its score (0-1), or
	 * null when skipped. Absent where there's no room for one (the phone).
	 */
	playMiniGame?: (game: MiniGame, reward: 'performance' | 'xp') => Promise<number | null>;
}

const KEY = Symbol('city-actions');

export function setCityActions(actions: CityActions): void {
	setContext(KEY, actions);
}

export function getCityActions(): CityActions {
	return getContext<CityActions>(KEY);
}
