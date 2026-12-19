import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/cards - A hand at the back-room card game ({ stake })
export const POST = gameAction('play cards', ({ gameId, userId, body }) => underworldService.playCards(gameId, userId, Number(body.stake)));
