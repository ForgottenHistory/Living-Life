import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/notes - Save a note ({ noteId?, title, body }; no noteId = a new one)
export const POST = gameAction('save the note', async ({ gameId, userId, body }) => {
	const noteId = body.noteId === undefined || body.noteId === null ? null : Number(body.noteId);
	if (noteId !== null && !Number.isInteger(noteId)) throw new GameActionError('Invalid note', 400);
	if (typeof body.title !== 'string' || typeof body.body !== 'string') throw new GameActionError('title and body are required', 400);
	return computerService.saveNote(gameId, userId, noteId, body.title, body.body);
});
