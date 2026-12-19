import { gameAction } from '$lib/server/gameEndpoint';
import { underworldService } from '$lib/server/services/underworldService';

// POST /api/games/[gameId]/underworld/job - Do a job for the fixer ({ jobId })
export const POST = gameAction('do a job', ({ gameId, userId, body }) => underworldService.doJob(gameId, userId, String(body.jobId ?? '')));
