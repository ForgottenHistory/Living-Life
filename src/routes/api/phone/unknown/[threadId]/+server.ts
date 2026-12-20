import { unknownAction } from '$lib/server/unknownEndpoint';
import { unknownNumberService } from '$lib/server/services/unknownNumberService';

// GET /api/phone/unknown/[threadId] - A thread with a number you don't have, marked read
export const GET = unknownAction('load the thread', ({ userId, threadId }) => unknownNumberService.view(userId, threadId));
