/**
 * Money in the middle of a text thread: someone in your phone sends you some,
 * or asks you for some, because the decision engine chose to. Tunables and
 * wording, shared by the server and the thread; paymentService does the rest.
 * How much is up to the character: there's no limit on it.
 */
import type { Message } from '$lib/server/db/schema';
import { formatMoney } from './money';

/** Sending them what they asked for. */
export const POINTS_MONEY_SENT = 8;

/** What the decision engine chose, before anything has moved. */
export interface PaymentPlan {
	kind: 'gift' | 'request';
	amount: number;
	note: string;
}

/** A payment as the thread shows it, on its notice. */
export interface PaymentView extends PaymentPlan {
	id: number;
	state: 'open' | 'paid' | 'declined';
}

export type ThreadMessage = Message & { payment?: PaymentView };

/** Its notice in the thread, which is how the character knows of it too. */
export function paymentNotice(p: PaymentPlan, charName: string, userName: string): string {
	const what = p.note ? `: "${p.note}"` : '';
	return p.kind === 'gift'
		? `[${charName} sent ${userName} ${formatMoney(p.amount)}${what}]`
		: `[${charName} asked ${userName} for ${formatMoney(p.amount)}${what}]`;
}
