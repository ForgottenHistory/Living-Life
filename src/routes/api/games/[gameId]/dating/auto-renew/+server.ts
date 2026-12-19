import { gameAction } from '$lib/server/gameEndpoint';
import { datingService } from '$lib/server/services/datingService';

// POST /api/games/[gameId]/dating/auto-renew - Cancel ({ on: false }) or resume ({ on: true }) a Spark plan; no time
export const POST = gameAction('change auto-renew', ({ gameId, userId, body }) => datingService.setAutoRenew(gameId, userId, body.on === true));
