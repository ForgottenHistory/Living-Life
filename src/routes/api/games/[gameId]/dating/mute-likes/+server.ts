import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/mute-likes - Mute ({ muted: true }) or unmute new-like notices on Spark, in every life; no time
export const POST = gameAction('change notifications', ({ gameId, userId, body }) => datingService.setLikesMuted(gameId, userId, body.muted === true));
