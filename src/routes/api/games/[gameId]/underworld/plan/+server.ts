import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/plan - Plan the heist ({ crew: characterId[], nightDay })
export const POST = gameAction('plan the heist', ({ gameId, userId, body }) => underworldService.plan(gameId, userId, Array.isArray(body.crew) ? body.crew.map(Number) : [], Number(body.nightDay)));
