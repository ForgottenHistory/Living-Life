import { unknownAction } from '$lib/server/unknownEndpoint';
import { unknownNumberService } from '$lib/server/services/unknownNumberService';

// POST /api/phone/unknown/[threadId]/pay - Send what they asked for (no time)
export const POST = unknownAction('send the money', ({ userId, threadId }) => unknownNumberService.pay(userId, threadId));
