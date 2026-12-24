/**
 * Skills: what you get better at by doing things. Stored as experience per
 * skill on the life (`games.skills`, JSON); the level is derived, never
 * stored. Shared by client and server.
 *
 * Levels run 0 to `MAX_SKILL_LEVEL`. Each level costs more than the last
 * (`XP_PER_LEVEL` times the level you're going to), so level 1 comes fast
 * and the top takes a long time.
 */

export const SKILLS = [
	{ id: 'fitness', label: 'Fitness', blurb: 'Stamina and shape. Gym, jogging, a home gym.' },
	{ id: 'strength', label: 'Strength', blurb: 'How hard you hit and what you can take. Weights, the heavy bag.' },
	{ id: 'fighting', label: 'Fighting', blurb: 'Landing a punch and seeing one coming. Sparring, and real fights.' },
	{ id: 'charisma', label: 'Charisma', blurb: 'How you come across. Grows from talking to people.' },
	{ id: 'logic', label: 'Logic', blurb: 'Thinking things through. Classes, books, a study.' },
	{ id: 'cooking', label: 'Cooking', blurb: 'Cheaper, better meals at home. Needs a kitchen.' },
	{ id: 'hacking', label: 'Hacking', blurb: 'Getting into machines that aren\'t yours, from the home computer.' },
	{ id: 'creativity', label: 'Creativity', blurb: 'Painting, writing, music. Sells, busks, impresses.' }
] as const;

export type SkillId = (typeof SKILLS)[number]['id'];

export const MAX_SKILL_LEVEL = 10;

/** Experience from level n-1 to n is n times this. */
export const XP_PER_LEVEL = 60;

export type SkillXp = Partial<Record<SkillId, number>>;

export function isSkillId(id: string): id is SkillId {
	return SKILLS.some((s) => s.id === id);
}

export function skillLabel(id: SkillId): string {
	return SKILLS.find((s) => s.id === id)?.label ?? id;
}

/** Experience needed to reach `level` from zero. */
export function xpForLevel(level: number): number {
	return (XP_PER_LEVEL * level * (level + 1)) / 2;
}

export function levelFor(xp: number): number {
	let level = 0;
	while (level < MAX_SKILL_LEVEL && xp >= xpForLevel(level + 1)) level++;
	return level;
}

/** Progress toward the next level, 0-1 (1 at the max). */
export function levelProgress(xp: number): number {
	const level = levelFor(xp);
	if (level >= MAX_SKILL_LEVEL) return 1;
	const from = xpForLevel(level);
	return (xp - from) / (xpForLevel(level + 1) - from);
}

/** Parse the stored JSON; anything malformed reads as no experience. */
export function parseSkills(json: string | null | undefined): SkillXp {
	if (!json) return {};
	try {
		const raw = JSON.parse(json);
		const out: SkillXp = {};
		for (const s of SKILLS) {
			const v = raw?.[s.id];
			if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[s.id] = v;
		}
		return out;
	} catch {
		return {};
	}
}

/** Levels for every skill, from the stored JSON. */
export function skillLevels(json: string | null | undefined): Record<SkillId, number> {
	const xp = parseSkills(json);
	return Object.fromEntries(SKILLS.map((s) => [s.id, levelFor(xp[s.id] ?? 0)])) as Record<SkillId, number>;
}

export function skillLevel(json: string | null | undefined, id: SkillId): number {
	return levelFor(parseSkills(json)[id] ?? 0);
}

/** A word for a level, for scenarios and labels. */
export function levelWord(level: number): string {
	if (level <= 0) return 'untrained';
	if (level <= 2) return 'a beginner';
	if (level <= 4) return 'decent';
	if (level <= 6) return 'skilled';
	if (level <= 8) return 'very skilled';
	return 'exceptional';
}
