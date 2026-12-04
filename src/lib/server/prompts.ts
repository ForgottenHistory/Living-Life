import fs from 'fs/promises';
import path from 'path';

/**
 * Prompt files. Two layers:
 *
 * - `data/prompts/<key>.txt` — the defaults. Tracked in git, and kept free of
 *   NSFW content.
 * - `data/prompts/personal/<key>.txt` — your own versions. Gitignored. When one
 *   exists it is used instead of the default.
 *
 * The Prompts page writes personal copies; saving text identical to the
 * default removes the copy, so "Reset to default" + save goes back to tracking
 * the default.
 */
export const PROMPTS_DIR = path.join(process.cwd(), 'data', 'prompts');
export const PERSONAL_PROMPTS_DIR = path.join(PROMPTS_DIR, 'personal');

const defaultPath = (key: string) => path.join(PROMPTS_DIR, `${key}.txt`);
const personalPath = (key: string) => path.join(PERSONAL_PROMPTS_DIR, `${key}.txt`);

async function readIfExists(file: string): Promise<string | null> {
	try {
		return await fs.readFile(file, 'utf-8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
		throw error;
	}
}

/** The prompt in use: your personal version if you have one, else the default. Throws if neither exists. */
export async function readPrompt(key: string): Promise<string> {
	const personal = await readIfExists(personalPath(key));
	if (personal !== null) return personal;
	const fallback = await readIfExists(defaultPath(key));
	if (fallback !== null) return fallback;
	throw new Error(`Prompt not found: ${key}`);
}

/** The tracked default, or null if there is none. */
export async function readDefaultPrompt(key: string): Promise<string | null> {
	return readIfExists(defaultPath(key));
}

/** Write the default itself (only when it's missing — first run from a copy without prompts). */
export async function writeDefaultPrompt(key: string, content: string): Promise<void> {
	await fs.mkdir(PROMPTS_DIR, { recursive: true });
	await fs.writeFile(defaultPath(key), content, 'utf-8');
}

/**
 * Save your version of a prompt. Identical to the default (ignoring trailing
 * whitespace and line endings) means you no longer have a personal version, so
 * the copy is removed rather than shadowing future changes to the default.
 */
export async function writePersonalPrompt(key: string, content: string): Promise<'personal' | 'default'> {
	const normalise = (s: string) => s.replace(/\r\n/g, '\n').trimEnd();
	const fallback = await readDefaultPrompt(key);
	if (fallback !== null && normalise(fallback) === normalise(content)) {
		await fs.rm(personalPath(key), { force: true });
		return 'default';
	}
	await fs.mkdir(PERSONAL_PROMPTS_DIR, { recursive: true });
	await fs.writeFile(personalPath(key), content, 'utf-8');
	return 'personal';
}
