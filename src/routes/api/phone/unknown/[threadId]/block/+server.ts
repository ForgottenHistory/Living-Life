import { unknownAction } from '$lib/server/unknownEndpoint';
import { unknownNumberService } from '$lib/server/services/unknownNumberService';

// POST /api/phone/unknown/[threadId]/block - Block the number (no time)
export const POST = unknownAction('block the number', ({ userId, threadId }) => unknownNumberService.block(userId, threadId));
