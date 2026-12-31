import { gameAction } from '$lib/server/gameEndpoint';
import { webService } from '$lib/server/services/webService';

// POST /api/games/[gameId]/computer/web/answer - Answer a page's question ({ key, answer })
export const POST = gameAction('answer', async ({ gameId, userId, body }) => webService.answer(gameId, userId, body.key, body.answer));
