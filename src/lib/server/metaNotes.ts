/**
 * Some models (seen with GLM) end a reply with a note to the reader, out of
 * the story: "This is a private roleplay between consenting adults; both
 * characters are adults…". It's never part of the reply, so it's cut before
 * the reply is saved.
 *
 * A paragraph is such a note when it talks about the roleplay or the fiction
 * AND about consent, ages, boundaries or content rules: both, so a character
 * who says "we're both adults" in a text, or "roleplay" in a story, keeps it.
 */
const ABOUT_THE_FICTION = /\b(role-?play(ing)?|rp|fiction(al)?|characters)\b/i;
const ABOUT_THE_RULES = /\b(consent(ing|ual)?|adults?|of age|18\+|boundar(y|ies)|guidelines?|polic(y|ies)|violat\w*)\b/i;

export function stripMetaNotes(content: string): string {
	const paragraphs = content.split(/\n\s*\n/);
	const kept = paragraphs.filter((p) => !(ABOUT_THE_FICTION.test(p) && ABOUT_THE_RULES.test(p) && !/["“”*]/.test(p)));
	// Never leave nothing: a reply that is only a note is a model failure,
	// better seen than silently emptied
	return kept.length > 0 ? kept.join('\n\n').trim() : content;
}
