import type { RequestHandler } from './$types';
import { gameAction } from '$lib/server/gameEndpoint';
import { GameActionError } from '$lib/server/services/gameActionError';
import { mailService } from '$lib/server/services/mailService';

// POST /api/games/[gameId]/mail/[action] - Your email ({ mailId }):
// read | read-all ({ folder }) | accept | decline | work | report |
// move ({ mailId, folder }) | empty-trash
export const POST: RequestHandler = (event) =>
	gameAction('do that with your mail', async ({ gameId, userId, body }) => {
		switch (event.params.action) {
			case 'read':
				return mailService.read(gameId, userId, body.mailId);
			case 'read-all':
				return mailService.readAll(gameId, userId, body.folder);
			case 'accept':
				return mailService.accept(gameId, userId, body.mailId);
			case 'decline':
				return mailService.decline(gameId, userId, body.mailId);
			case 'work':
				return mailService.work(gameId, userId, body.mailId);
			case 'report':
				return mailService.report(gameId, userId, body.mailId);
			case 'move':
				return mailService.move(gameId, userId, body.mailId, body.folder);
			case 'empty-trash':
				return mailService.emptyTrash(gameId, userId);
			default:
				throw new GameActionError('No such action', 404);
		}
	})(event);
