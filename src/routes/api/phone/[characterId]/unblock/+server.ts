import { contactAction } from '$lib/server/contactEndpoint';
import { contactService } from '$lib/server/services/contactService';

// POST /api/phone/[characterId]/unblock - Let them swap numbers with you again (no time)
export const POST = contactAction('unblock them', ({ game, characterId }) => contactService.unblock(game, characterId));
