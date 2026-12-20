import { contactAction } from '$lib/server/contactEndpoint';
import { contactService } from '$lib/server/services/contactService';

// POST /api/phone/[characterId]/remove - Take them out of your phone (no time)
export const POST = contactAction('remove the contact', ({ game, characterId }) => contactService.remove(game, characterId));
