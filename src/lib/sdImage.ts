/**
 * An SD image message, stored as the template's chat images are:
 * `[SD_IMAGE]<url>|<prompt>[/SD_IMAGE]` as the whole content. In a text
 * thread the second part is what's in the picture (the character's base tags
 * plus the tags chosen for this photo), not the full SD prompt (which sdService
 * logs), so it can stand in for the photo in a prompt.
 */
const SD_IMAGE = /^\[SD_IMAGE\](.+?)\|(.+?)\[\/SD_IMAGE\]$/s;

export function parseSdImage(content: string): { src: string; prompt: string } | null {
	const match = content.match(SD_IMAGE);
	return match ? { src: match[1], prompt: match[2] } : null;
}

export function sdImageContent(src: string, prompt: string): string {
	// One line, so a text reply's versions (whole replies, split by line) keep it whole
	return `[SD_IMAGE]${src}|${prompt.replace(/\s*\n\s*/g, ' ')}[/SD_IMAGE]`;
}

/** How a photo reads in a transcript: what's in it, not the file. */
export function photoLine(content: string): string {
	const image = parseSdImage(content);
	return image ? `[Photo: ${image.prompt}]` : content;
}
