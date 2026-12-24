import type { MiddlemanView } from '$lib/server/services/dropshipService';
import { formatMoney } from '$lib/game/money';

/** The app's data once you have a shop. */
export type ShopView = Extract<MiddlemanView, { shop: object }>;
export type ProductView = ShopView['products'][number];
export type OfferView = ProductView['offers'][number];

/** Runs an action on the server; the result, or null when it failed (the host shows why). */
export type ShopAction = (key: string, path: string, body: object) => Promise<{ outcome: string } | null>;
/** The same for something that takes time at the computer. */
export type ShopTimedAction = (key: string, label: string, path: string, body: object) => Promise<{ outcome: string } | null>;

export const TONE: Record<'good' | 'bad' | 'neutral', string> = {
	good: 'text-[var(--success)]',
	bad: 'text-[var(--error)]',
	neutral: 'text-[var(--text-secondary)]'
};

/** A supplier's price, in what they're paid in. */
export const costLabel = (amount: number, inVeil: boolean) => (inVeil ? `${amount.toLocaleString('en-US')} VEIL` : formatMoney(amount));
