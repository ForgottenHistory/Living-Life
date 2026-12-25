/**
 * Money in the middle of a text thread: someone in your phone sends you some,
 * or asks you for some, because the decision engine chose to. Tunables and
 * wording, shared by the server and the thread; paymentService does the rest.
 */
import type { Message } from '$lib/server/db/schema';
import { formatMoney } from './money';
import { relationshipLevel, type RelationshipLevel } from './people';

/** Days a character's generosity is counted over. */
export const GIFT_DAYS = 7;
/** The most they'd part with for you over GIFT_DAYS, by how close you are. */
export const GIFT_MOST: Record<RelationshipLevel['id'], number> = {
	strained: 0,
	acquaintance: 20,
	friend: 75,
	close: 200,
	best: 400
};
/** Sending them what they asked for. */
export const POINTS_MONEY_SENT = 8;

export const giftMost = (points: number): number => GIFT_MOST[relationshipLevel(points).id];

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
