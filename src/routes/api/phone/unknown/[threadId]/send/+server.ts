import { unknownAction } from '$lib/server/unknownEndpoint';
import { unknownNumberService } from '$lib/server/services/unknownNumberService';

// POST /api/phone/unknown/[threadId]/send - { message }: text them back (takes a minute)
export const POST = unknownAction('send the text', ({ userId, threadId, body }) =>
	unknownNumberService.send(userId, threadId, typeof body.message === 'string' ? body.message : '')
);
