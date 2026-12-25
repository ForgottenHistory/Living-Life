import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { GameActionError } from '$lib/server/services/gameActionError';
import { textService } from '$lib/server/services/textService';

// POST /api/phone/[characterId]/payment - Answer money they've asked for in
// the thread ({ paymentId, pay }). Takes no time. The thread gets a notice
// saying so. Returns { messages, game }.
export const POST: RequestHandler = async ({ cookies, params, request }) => {
	const userId = cookies.get('userId');
	if (!userId) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const characterId = parseInt(params.characterId);
	if (!Number.isFinite(characterId)) {
		return json({ error: 'Invalid contact' }, { status: 400 });
	}

	try {
		const body = await request.json().catch(() => ({}));
		if (typeof body.paymentId !== 'number' || typeof body.pay !== 'boolean') {
			return json({ error: 'paymentId and pay are required' }, { status: 400 });
		}
		const result = await textService.answerPayment(parseInt(userId), characterId, body.paymentId, body.pay);
		if (!result) {
			return json({ error: 'Not in your phone' }, { status: 404 });
		}
		return json(result);
	} catch (error) {
		if (error instanceof GameActionError) {
			return json({ error: error.message }, { status: error.status });
		}
		console.error('Failed to answer the payment:', error);
		return json({ error: 'Failed to answer the payment' }, { status: 500 });
	}
};
