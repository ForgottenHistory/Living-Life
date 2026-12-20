import { contactAction } from '$lib/server/contactEndpoint';
import { contactService } from '$lib/server/services/contactService';

// POST /api/phone/[characterId]/block - Remove them and stop them swapping numbers with you again (no time)
export const POST = contactAction('block them', ({ game, characterId }) => contactService.block(game, characterId));
