import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { computerService } from '$lib/server/services/computerService';

// POST /api/games/[gameId]/computer/notes/delete - Delete a note ({ noteId })
export const POST = gameAction('delete the note', async ({ gameId, userId, body }) => {
	const noteId = Number(body.noteId);
	if (!Number.isInteger(noteId)) throw new GameActionError('noteId is required', 400);
	return computerService.deleteNote(gameId, userId, noteId);
});
