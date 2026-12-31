/**
 * The city's web, browsed with **Wander** on the home computer. Shared by
 * client and server; `webService` runs it, `$lib/server/web/` has the sites.
 *
 * - **Every page is text in one small format** (`parsePage`): the authored
 *   sites and the ones the Content LLM writes alike. A new site is only data.
 * - **Every address goes somewhere.** One nobody has written is written by the
 *   Content LLM the first time you go there (`content_web_page.txt`), then
 *   kept, so it's the same site when you come back.
 * - **Characters use it too**: homepages, and posts on the boards. They're
 *   only written while you're online, so a life without a computer (or one
 *   whose computer never opens Wander) costs no tokens.
 * - Loading a page takes WEB_PAGE_MINUTES. Going back to one doesn't.
 */

export const BROWSER_NAME = 'Wander';
/** Where the browser starts: the search engine. */
export const WEB_HOME = 'fetch.city';
/** The hand-kept list of links. */
export const WEB_LIST = 'repository.city';
/** What the search engine puts before the words. */
export const SEARCH_PATH = 'fetch.city/search/';
/** Where characters keep their pages (`homepages.city/~name`). */
export const HOMEPAGES = 'homepages.city';

/** Minutes a page takes to load and read. */
export const WEB_PAGE_MINUTES = 2;

/** `contacts.locationId` of someone who found you through Missed Connections. Read through `metPlaceLabel`. */
export const WEB_LOCATION_ID = 'web:missed';

export function isWebContact(locationId: string): boolean {
	return locationId === WEB_LOCATION_ID;
}

/** Days between two posts by characters on the boards, drawn between these. */
export const WEB_POST_GAP_DAYS = { min: 0.5, max: 1.5 } as const;
/** However long you've been offline, at most this many are written when you come back. */
export const WEB_POSTS_WAITING = 3;
/** A Missed Connections post from someone who doesn't know you is about you this often (if you've been anywhere). */
export const MISSED_YOU_CHANCE = 0.55;
/** Days a post stays in what characters can tell about themselves in scenarios. */
export const WEB_TALK_DAYS = 7;

/** How a site looks (`.web-<look>` in app.css). */
export const LOOKS = ['plain', 'geo', 'paper', 'forum', 'wiki', 'corp', 'cute', 'amber', 'occult', 'sale', 'zine', 'garden'] as const;
export type Look = (typeof LOOKS)[number];

// ── Addresses ──

const ADDRESS = /^[a-z0-9~-]+(\.[a-z0-9-]+)+(\/[a-z0-9~._-]+)*$/;

/** What was typed as an address, or null when it isn't one (then it's a search). `/about` is on the site of `base`. */
export function toAddress(typed: string, base?: string): string | null {
	let text = typed.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '');
	if (text.startsWith('/')) {
		if (!base) return null;
		text = siteOf(base) + text;
	}
	text = text.replace(/\/+$/, '');
	return ADDRESS.test(text) ? text : null;
}

/** "a.city/b/c" → "a.city". */
export const siteOf = (address: string) => address.split('/')[0];

/** Words as they go into an address. */
export function slug(text: string): string {
	return text
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

export const searchAddress = (query: string) => SEARCH_PATH + slug(query);

// ── Pages ──

/** A piece of a line: words, or a link when `to` is set. */
export interface Span {
	text: string;
	to?: string;
	bold?: boolean;
	italic?: boolean;
	struck?: boolean;
}

export type Block =
	| { t: 'h'; level: 1 | 2; spans: Span[] }
	| { t: 'p'; spans: Span[] }
	| { t: 'quote'; spans: Span[] }
	| { t: 'list'; items: Span[][] }
	| { t: 'links'; items: { to: string; label: string; note: string }[] }
	| { t: 'table'; rows: Span[][][] }
	| { t: 'shout'; text: string }
	| { t: 'sign'; spans: Span[] }
	| { t: 'post'; who: string; spans: Span[]; when: string }
	| { t: 'items'; items: { name: string; price: string; text: string }[] }
	| { t: 'big'; text: string }
	| { t: 'pic'; place: string; phase: string | null; caption: string }
	| { t: 'code'; lines: string[] }
	| { t: 'counter'; digits: string }
	| { t: 'rule' }
	| { t: 'split'; left: Block[]; right: Block[] }
	/** A button the site answers to (webService.claim). */
	| { t: 'claim'; key: string; label: string }
	/** A question with a right answer (webService.answer). */
	| { t: 'ask'; key: string; question: string }
	/** Norbert's snail, to be found. */
	| { t: 'snail'; found: boolean }
	/** Something that does something: its data is filled in by the server. */
	| { t: 'widget'; name: string; data: unknown }
	| { t: 'board'; id: string; data: BoardView | null };

export interface ParsedPage {
	title: string;
	tagline: string;
	look: Look;
	emoji: string;
	blocks: Block[];
	/** Skills reading it teaches, the first time. */
	learn: { skill: string; xp: number }[];
}

/** A line's links, **bold**, *italic* and ~~struck~~. */
export function parseSpans(line: string, base?: string): Span[] {
	const spans: Span[] = [];
	const pattern = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|~~([^~]+)~~/g;
	let at = 0;
	for (const m of line.matchAll(pattern)) {
		if (m.index > at) spans.push({ text: line.slice(at, m.index) });
		at = m.index + m[0].length;
		if (m[1] !== undefined || m[4] !== undefined) {
			const target = m[1] ?? m[4];
			const to = toAddress(target, base);
			spans.push(to ? { text: m[2] ?? m[3] ?? target, to } : { text: m[2] ?? m[3] ?? target });
		} else if (m[5] !== undefined) spans.push({ text: m[5], bold: true });
		else if (m[6] !== undefined) spans.push({ text: m[6], italic: true });
		else spans.push({ text: m[7], struck: true });
	}
	if (at < line.length) spans.push({ text: line.slice(at) });
	return spans;
}

/**
 * Read a page. One line, one thing:
 *
 * ```
 * TITLE: … / TAGLINE: … / LOOK: … / EMOJI: …   once, at the top
 * # Heading   ## Smaller   - list   > quote   ---   plain lines are paragraphs
 * LINK: address | label | note        SHOUT: scrolling text     SIGN: a notice in a box
 * POST: who | text | when             ITEM: name | price | text ROW: a | b | c
 * BIG: 🦆   PIC: place:phase | caption CODE: …   COUNTER: 004211
 * SPLIT … OTHER … END                 two columns
 * // a note only View source shows
 * ```
 *
 * And for the authored sites: WIDGET, BOARD, CLAIM, ASK, SNAIL, LEARN.
 * Anything it doesn't know is a paragraph, so a model that strays still gives a page.
 */
export function parsePage(source: string, address: string): ParsedPage {
	const page: ParsedPage = { title: siteOf(address), tagline: '', look: 'plain', emoji: '🌐', blocks: [], learn: [] };
	let into = page.blocks;
	let split: Extract<Block, { t: 'split' }> | null = null;
	const spans = (text: string) => parseSpans(text, address);
	const parts = (text: string) => text.split('|').map((s) => s.trim());
	/** The last block if it's of this sort, so neighbours join up; a new one otherwise. */
	function joined<T extends Block['t']>(t: T, make: () => Extract<Block, { t: T }>): Extract<Block, { t: T }> {
		const last = into.at(-1);
		if (last?.t === t) return last as Extract<Block, { t: T }>;
		const block = make();
		into.push(block);
		return block;
	}

	for (const raw of source.split('\n')) {
		const line = raw.trim();
		if (!line || line.startsWith('//') || line.startsWith('```')) continue;
		const key = line.match(/^\**([A-Z]{3,8})\**(?::\**\s*(.*))?$/);
		const rest = key?.[2]?.trim() ?? '';
		switch (key?.[1]) {
			case 'TITLE':
				if (rest) page.title = rest;
				continue;
			case 'TAGLINE':
				page.tagline = rest;
				continue;
			case 'LOOK':
				if ((LOOKS as readonly string[]).includes(rest.toLowerCase())) page.look = rest.toLowerCase() as Look;
				continue;
			case 'EMOJI':
				if (rest) page.emoji = rest;
				continue;
			case 'LINK': {
				const [to, label, note] = parts(rest);
				const target = toAddress(to, address);
				if (target) joined('links', () => ({ t: 'links', items: [] })).items.push({ to: target, label: label || target, note: note ?? '' });
				continue;
			}
			case 'SHOUT':
				into.push({ t: 'shout', text: rest });
				continue;
			case 'SIGN':
				into.push({ t: 'sign', spans: spans(rest) });
				continue;
			case 'POST': {
				const [who, text, when] = parts(rest);
				into.push({ t: 'post', who, spans: spans(text ?? ''), when: when ?? '' });
				continue;
			}
			case 'ITEM': {
				const [name, price, text] = parts(rest);
				joined('items', () => ({ t: 'items', items: [] })).items.push({ name, price: price ?? '', text: text ?? '' });
				continue;
			}
			case 'ROW':
				joined('table', () => ({ t: 'table', rows: [] })).rows.push(parts(rest).map(spans));
				continue;
			case 'BIG':
				into.push({ t: 'big', text: rest });
				continue;
			case 'PIC': {
				const [where, caption] = parts(rest);
				const [place, phase] = where.split(':');
				into.push({ t: 'pic', place, phase: phase ?? null, caption: caption ?? '' });
				continue;
			}
			case 'CODE':
				joined('code', () => ({ t: 'code', lines: [] })).lines.push(raw.replace(/^\s*CODE: ?/, ''));
				continue;
			case 'COUNTER':
				into.push({ t: 'counter', digits: rest.replace(/\D/g, '') || '0' });
				continue;
			case 'SPLIT':
				split = { t: 'split', left: [], right: [] };
				page.blocks.push(split);
				into = split.left;
				continue;
			case 'OTHER':
				if (split) into = split.right;
				continue;
			case 'END':
				into = page.blocks;
				split = null;
				continue;
			case 'CLAIM': {
				const [id, label] = parts(rest);
				into.push({ t: 'claim', key: id, label });
				continue;
			}
			case 'ASK': {
				const [id, question] = parts(rest);
				into.push({ t: 'ask', key: id, question });
				continue;
			}
			case 'SNAIL':
				into.push({ t: 'snail', found: false });
				continue;
			case 'WIDGET':
				into.push({ t: 'widget', name: rest, data: null });
				continue;
			case 'BOARD':
				into.push({ t: 'board', id: rest, data: null });
				continue;
			case 'LEARN': {
				const [skill, xp] = rest.split(/\s+/);
				page.learn.push({ skill, xp: Number(xp) });
				continue;
			}
		}
		if (/^-{3,}$/.test(line)) into.push({ t: 'rule' });
		else if (/^#{1,6}\s/.test(line)) into.push({ t: 'h', level: line.startsWith('# ') ? 1 : 2, spans: spans(line.replace(/^#+\s*/, '')) });
		else if (/^[-•]\s/.test(line)) joined('list', () => ({ t: 'list', items: [] })).items.push(spans(line.slice(2)));
		else if (/^>\s?/.test(line)) into.push({ t: 'quote', spans: spans(line.replace(/^>\s?/, '')) });
		else into.push({ t: 'p', spans: spans(line) });
	}
	return page;
}

// ── What the client gets ──

export interface BoardReply {
	id: number;
	author: string;
	image: string | null;
	content: string;
	when: string;
	yours: boolean;
}

export interface BoardPost {
	/** A row's id, or `seed:<n>` for one that comes with the site. */
	key: string;
	author: string;
	image: string | null;
	subject: string;
	content: string;
	stars: number | null;
	when: string;
	yours: boolean;
	/** On Missed Connections: you can say it's you. `answer` is what came back. */
	claimable: boolean;
	answer: string | null;
	replies: BoardReply[];
}

export interface BoardView {
	id: string;
	/** The button and the box you write in; null where you can't. */
	compose: { label: string; placeholder: string; subject: boolean; places: { id: string; name: string }[] | null } | null;
	replies: boolean;
	posts: BoardPost[];
}

export interface WebPageView extends Omit<ParsedPage, 'learn'> {
	address: string;
	/** As it was written, for View source. */
	source: string;
	/** Nobody had been here before you: the Content LLM wrote it. */
	uncharted: boolean;
	/** Somebody is writing on it right now. */
	waiting: boolean;
}

export interface WebLink {
	address: string;
	title: string;
	emoji: string;
}

/** What the browser knows about you: your bookmarks and where you've been. */
export interface WebShelf {
	bookmarks: WebLink[];
	history: (WebLink & { when: string })[];
}
