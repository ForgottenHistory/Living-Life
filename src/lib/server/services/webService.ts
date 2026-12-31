import { db } from '../db';
import { characters, contacts, conversations, coworkers, games, placeVisits, webFlags, webPages, webPosts, webVisits } from '../db/schema';
import type { Game, WebPost } from '../db/schema';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, like, or } from 'drizzle-orm';
import { gameService, type ActionResult } from './gameService';
import { GameActionError } from './gameActionError';
import { bioService, descriptionOf } from './bioService';
import { computerService } from './computerService';
import { contactService } from './contactService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { encounterService, NO_ENCOUNTER } from './encounterService';
import { lifeService } from './lifeService';
import { callLlm } from './llmCallService';
import { mailService } from './mailService';
import { memoryService } from './memoryService';
import { personaService } from './personaService';
import { textService } from './textService';
import { processConditionals } from '../llm';
import { readPrompt } from '../prompts';
import { BOARDS, getBoard } from '../web/boards';
import { SITES, SNAILS, allPages, authoredPage, isAuthored, searchText } from '../web/sites';
import { CATEGORIES, type SiteContext } from '../web/types';
import { trimBio } from '$lib/game/apps';
import { LOCATIONS, getLocation, isOpenAt, placeAt, sceneImage } from '$lib/game/city';
import { MINUTES_PER_DAY } from '$lib/game/clock';
import { upcomingEvents } from '$lib/game/events';
import { holidayOn } from '$lib/game/holidays';
import { absMinutes, jobFor } from '$lib/game/jobs';
import { formatMoney } from '$lib/game/money';
import { spendTime } from '$lib/game/needs';
import { newsEffect, seeded } from '$lib/game/news';
import { isSkillId, skillLabel } from '$lib/game/skills';
import { getOutfit } from '$lib/game/wardrobe';
import {
	HOMEPAGES,
	MISSED_YOU_CHANCE,
	SEARCH_PATH,
	WEB_HOME,
	WEB_LOCATION_ID,
	WEB_PAGE_MINUTES,
	WEB_POSTS_WAITING,
	WEB_POST_GAP_DAYS,
	parsePage,
	siteOf,
	slug,
	toAddress,
	type Block,
	type BoardPost,
	type BoardView,
	type WebLink,
	type WebPageView,
	type WebShelf
} from '$lib/game/web';

type Character = typeof characters.$inferSelect;

const cents = (n: number) => Math.round(n * 100) / 100;
const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const nowOf = (game: Pick<Game, 'day' | 'hour' | 'minute'>) => absMinutes(game.day, game.hour, game.minute);
const fillPrompt = (template: string, vars: Record<string, string>) =>
	processConditionals(template, vars).replace(/\{\{(\w+)\}\}/g, (m, name) => (name in vars ? vars[name] : m));
/** The card's `{{char}}` and `{{user}}` as names, for a prompt. */
const about = (c: Character) => descriptionOf(c).replace(/\{\{char\}\}/gi, () => c.name).replace(/\{\{user\}\}/gi, 'someone');

/** Pages being written right now, so asking twice doesn't write them twice. */
const writing = new Map<string, Promise<string>>();
/** Posts being written right now, by row. */
const posting = new Set<number>();

/** What all the snails together pay. */
const SNAIL_PRIZE = 500;

/** Buttons on authored pages, once each: what they pay, and what's said. */
const CLAIMS: Record<string, { address: string; pays: number; said: string; feed: string }> = {
	terms: { address: 'terms.city', pays: 20, said: 'Gareth has sent you $20. He says his mum is delighted.', feed: 'Read the terms and conditions, all of them. There was $20 in clause 13.' },
	colin: { address: 'waitingroom.city/inside', pays: 120, said: 'It was $120, folded very small. "For the bus," says Colin.', feed: 'Waited your turn at waitingroom.city. Colin gave you $120 and a biscuit.' },
	pamela: { address: 'cityhall.city/form-27b/lunch', pays: 40, said: 'Your complaint has been upheld. City Hall pays you $40, and nobody can say what for.', feed: 'Got form 27B stamped. City Hall owes you $40, apparently.' }
};

/** Questions on authored pages: what counts as right, where it lets you in. */
const ANSWERS: Record<string, { address: string; right: RegExp; to: string; wrong: string }> = {
	'zero-line': { address: 'laststop.city', right: /\bumbrella\b|\bbrolly\b/i, to: 'laststop.city/log', wrong: "That's not it. Next stop in a minute. There's always a next stop." }
};
const FARE_REFUND = 313;

/** What the button says, press by press. The last line stays. */
const PRESSES = [
	'It said not to.',
	'You did it again.',
	'What did you think would happen?',
	'Nothing happens. It really is just a button.',
	'Somewhere across town, a light came on in a kitchen. That was probably not you.',
	'It was you.',
	'She thinks it is the wiring.',
	'Please stop. She has called an electrician.',
	'He is on his way. He charges for the visit.',
	'He is very nice, actually.',
	'His name is Tom.',
	'They are having tea. The light is fine now. Leave it.',
	'You pressed it again. The light went off. They both laughed.',
	'He has asked if she likes noodles.',
	'She does.',
	'No, nothing is going to happen this time. They are out.',
	'They are still out.',
	'It is late. She is home. She left the light on.',
	'Some weeks have gone by.',
	'He has fixed everything in that flat. There was nothing wrong with most of it.',
	'He has a key now.',
	'All right. One more.',
	'There is going to be a wedding. They tell people they met because of a bad switch. You may stop now. Thank you.'
];

/** The rock's letters: days after you adopted it. `{rock}` is its name. */
const ROCK_LETTERS: readonly { days: number; subject: string; body: string }[] = [
	{ days: 0.2, subject: 'hello', body: "Hello.\n\nThis is {rock}. They said you gave me a name. I have been here since before there were fish, and nobody had thought of that.\n\nI'll write again when something happens.\n\n{rock}" },
	{ days: 2, subject: 'something happened', body: 'Dear {name},\n\nA bird stood on me.\n\nThen it went.\n\nI wanted you to be the first to know.\n\n{rock}' },
	{ days: 6, subject: 'the gravel', body: "Dear {name},\n\nI told the gravel I have somebody. They didn't believe me, so I read them your name. It went quiet. There are four thousand of them and it went quiet.\n\n{rock}" },
	{ days: 12, subject: 'question', body: "Dear {name},\n\nDo you sit down enough? I'm good at it, and I'd be happy to give advice.\n\nStep one: be somewhere.\nStep two: that's it.\n\n{rock}" },
	{ days: 20, subject: 'i moved', body: 'Dear {name},\n\nI moved. A child kicked me. I went about a metre. I can see the road now, and a different bit of sky.\n\nI would not have chosen it, and it is better here. I thought you should hear that from somebody.\n\n{rock}' },
	{ days: 28, subject: 'a month', body: "Dear {name},\n\nThey say it's been a month. I had to ask what that is. It's very short. You must be busy.\n\nThank you for the name. I've had it for one month of three hundred million years and it's the best thing I've got.\n\nI found this under me. I don't need it.\n\n{rock}" }
];
/** What was under the rock. */
const ROCK_GIFT = 50;

/** What a new site can be, when its address doesn't say: one drawn each time. */
const SITE_KINDS = [
	'a club with very few members and very firm rules',
	'a small firm selling one thing, run by one person',
	'somebody documenting the same thing every day',
	'a page made to win an argument with one particular person',
	'a museum of something nobody else would keep',
	'instructions for something people do not usually need instructions for',
	'a fan page for something that has never had fans',
	'a memorial, kept up with care, for something small',
	'a warning about something local that nobody believes',
	'a support group for a very particular problem',
	'a diary that was supposed to be private',
	'a record of a competition that got out of hand'
];

/** Words the "take me somewhere" button makes addresses from when the list runs dry. */
const LOST_WORDS = {
	first: ['tiny', 'secret', 'wrong', 'night', 'sad', 'loud', 'spare', 'honest', 'wet', 'borrowed', 'second', 'retired', 'illegal', 'gentle', 'haunted', 'left', 'emergency', 'unfinished', 'free', 'angry'],
	second: ['ladders', 'hats', 'geese', 'spoons', 'doors', 'trombones', 'lamps', 'cheese', 'stairs', 'gloves', 'keys', 'puddles', 'neighbours', 'wigs', 'moths', 'sandwiches', 'elevators', 'balconies', 'buttons', 'onions'],
	last: ['club', 'museum', 'watch', 'forum', 'rental', 'rescue', 'diary', 'society', 'archive', 'exchange', 'hotline', 'facts']
};

/**
 * The web on the home computer ($lib/game/web.ts): opening pages, authored or
 * written by the Content LLM; the search engine; the boards, where characters
 * post and you can too; and what the sites do. Everything here needs you at
 * the computer, and nothing is written while you're away from it, so a life
 * without one never costs a token.
 */
class WebService {
	private async at(gameId: number, userId: number): Promise<Game | null> {
		const game = await gameService.getGameById(gameId, userId);
		if (game) computerService.assertAtComputer(game);
		return game;
	}

	private async flags(gameId: number): Promise<Map<string, { value: string; at: number }>> {
		const rows = await db.select().from(webFlags).where(eq(webFlags.gameId, gameId));
		return new Map(rows.map((r) => [r.key, { value: r.value, at: r.at }]));
	}

	/** Note something done; false if it had been already. */
	private async flag(game: Game, key: string, value = ''): Promise<boolean> {
		const made = await db.insert(webFlags).values({ gameId: game.id, key, value, at: nowOf(game) }).onConflictDoNothing().returning({ id: webFlags.id });
		return made.length > 0;
	}

	private async context(game: Game, userId: number): Promise<SiteContext> {
		return { game, name: (await personaService.getActiveUserInfo(userId)).name, now: nowOf(game), flags: await this.flags(game.id) };
	}

	private async write(userId: number, logType: string, who: string, prompt: string, vars: Record<string, string>): Promise<string> {
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: fillPrompt(await readPrompt(prompt), vars) }],
			settings,
			logType,
			logCharacterName: who
		});
		const text = result.content.trim();
		if (!text) throw new Error('The model returned nothing');
		return text;
	}

	// ── The browser ────────────────────────────────────────────────────────

	/** Opening the browser: your bookmarks and history. Characters' posts due since you were last online are written now. */
	async open(gameId: number, userId: number): Promise<{ shelf: WebShelf } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		// Left half-written when the server stopped: nobody's coming back to them
		const left = await db.select({ id: webPosts.id }).from(webPosts).where(and(eq(webPosts.gameId, gameId), eq(webPosts.pending, true)));
		const lost = left.map((p) => p.id).filter((id) => !posting.has(id));
		if (lost.length > 0) await db.delete(webPosts).where(inArray(webPosts.id, lost));
		await this.charactersPost(game, userId);
		return { shelf: await this.shelf(game) };
	}

	private async shelf(game: Game): Promise<WebShelf> {
		const rows = await db.select().from(webVisits).where(eq(webVisits.gameId, game.id)).orderBy(desc(webVisits.lastAt), desc(webVisits.id));
		const link = (r: (typeof rows)[number]): WebLink => ({ address: r.address, title: r.title, emoji: r.emoji });
		return {
			bookmarks: rows.filter((r) => r.bookmarked).map(link),
			history: rows.map((r) => ({ ...link(r), when: ago(nowOf(game), r.lastAt) }))
		};
	}

	/**
	 * Go to an address. The page is worked out (or written) first, then the
	 * minutes it took pass. `quiet` looks again at a page you've already been
	 * to, without time passing: going back, or seeing whether someone answered.
	 */
	async go(
		gameId: number,
		userId: number,
		typed: string,
		quiet: boolean
	): Promise<(ActionResult & { page: WebPageView; shelf: WebShelf; learned: string[] }) | null> {
		const before = await this.at(gameId, userId);
		if (!before) return null;
		const address = toAddress(typed);
		if (!address) throw new GameActionError("That isn't an address", 400);
		// The queue starts when you first join it
		if (siteOf(address) === 'waitingroom.city') await this.flag(before, 'queue');
		const { source, uncharted } = await this.source(before, userId, address);

		// Writing a page takes a while: the life as it is now, and still at the desk
		let game = (await this.at(gameId, userId))!;
		const parsed = parsePage(source, address);
		const [visited] = await db.select().from(webVisits).where(and(eq(webVisits.gameId, gameId), eq(webVisits.address, address))).limit(1);

		let passedOut: number | null = null;
		const learned: string[] = [];
		if (!quiet || !visited) {
			let skills = game.skills;
			for (const { skill, xp } of parsed.learn) {
				if (!isSkillId(skill) || !(await this.flag(game, `learned:${address}:${skill}`))) continue;
				skills = (await lifeService.gainSkill({ ...game, skills }, skill, xp)).skills;
				learned.push(skillLabel(skill));
			}
			const spent = spendTime(game, WEB_PAGE_MINUTES);
			passedOut = spent.passedOut;
			// As at the arcade: only a new hour counts as a stretch at home
			const newHour = spent.set.hour !== game.hour || spent.set.day !== game.day;
			const encounter = passedOut !== null ? NO_ENCOUNTER : newHour ? await encounterService.roll(userId, game.id, game.locationId, 'waited', spent.set) : {};
			const [updated] = await db.update(games).set({ skills, ...encounter, ...spent.set, updatedAt: new Date() }).where(eq(games.id, gameId)).returning();
			if (newHour) {
				memoryService.summariseEnded(gameId, userId);
				textService.missedMeetups(gameId, userId);
				gameService.maybeTextFirst(updated, userId, passedOut);
			}
			game = await lifeService.catchUp(updated, userId);
			await db
				.insert(webVisits)
				.values({ gameId, address, title: parsed.title, emoji: parsed.emoji, firstAt: nowOf(game), lastAt: nowOf(game) })
				.onConflictDoUpdate({ target: [webVisits.gameId, webVisits.address], set: { title: parsed.title, emoji: parsed.emoji, lastAt: nowOf(game) } });
		}
		return { game, passedOut, learned, page: await this.view(game, userId, address, source, uncharted), shelf: await this.shelf(game) };
	}

	/** Add a page you've been to to your bookmarks, or take it off. */
	async bookmark(gameId: number, userId: number, address: string, on: boolean): Promise<{ shelf: WebShelf } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		await db.update(webVisits).set({ bookmarked: on }).where(and(eq(webVisits.gameId, gameId), eq(webVisits.address, address)));
		return { shelf: await this.shelf(game) };
	}

	/** Somewhere you haven't been: a site off the list, or an address nobody's tried. */
	async lost(gameId: number, userId: number): Promise<{ address: string } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		const been = new Set((await db.select({ address: webVisits.address }).from(webVisits).where(eq(webVisits.gameId, gameId))).map((v) => v.address));
		const fresh = SITES.filter((s) => s.category !== null && !been.has(s.address));
		if (fresh.length > 0 && Math.random() < 0.6) return { address: pick(fresh).address };
		for (;;) {
			const { first, second, last } = LOST_WORDS;
			const address = `${pick(first)}${pick(second)}${Math.random() < 0.4 ? pick(last) : ''}.city`;
			if (!been.has(address)) return { address };
		}
	}

	// ── Pages ──────────────────────────────────────────────────────────────

	/** The text of a page, `{name}` and the like filled in. */
	private async source(game: Game, userId: number, address: string): Promise<{ source: string; uncharted: boolean }> {
		const ctx = await this.context(game, userId);
		const fill = (text: string) =>
			text.replace(/\{(name|city|snails)\}/g, (_m, key) => ({ name: ctx.name, city: game.cityName, snails: String(SNAILS.length) })[key as string]!);
		const authored = authoredPage(address);
		if (authored !== null) return { source: fill(typeof authored === 'string' ? authored : authored(ctx)), uncharted: false };
		if (address.startsWith(SEARCH_PATH)) {
			return { source: `TITLE: ${address.slice(SEARCH_PATH.length).replace(/-/g, ' ')} · Fetch\nLOOK: plain\nEMOJI: 🐕\nWIDGET: results`, uncharted: false };
		}

		const [kept] = await db.select().from(webPages).where(and(eq(webPages.gameId, game.id), eq(webPages.address, address))).limit(1);
		if (kept) return { source: kept.source, uncharted: false };
		if (address.startsWith(`${HOMEPAGES}/~`)) return this.homepage(game, userId, address);
		if (isAuthored(address)) return { source: missing(address), uncharted: false };
		try {
			return { source: await this.once(`${game.id}:${address}`, () => this.writeSite(game, userId, address)), uncharted: true };
		} catch (error) {
			console.error(`🌐 Couldn't write ${address}:`, error instanceof Error ? error.message : error);
			throw new GameActionError(`${siteOf(address)} took too long to answer. The Content LLM writes new sites: check it in Settings, or try again.`, 502);
		}
	}

	/** Write something once, however often it's asked for while it's being written. */
	private once(key: string, run: () => Promise<string>): Promise<string> {
		const running = writing.get(key);
		if (running) return running;
		const promise = run().finally(() => writing.delete(key));
		writing.set(key, promise);
		return promise;
	}

	private async keep(game: Game, address: string, source: string, characterId: number | null = null): Promise<string> {
		await db.insert(webPages).values({ gameId: game.id, address, source, characterId }).onConflictDoNothing();
		return source;
	}

	/** A site nobody has written, by its address and whatever the link to it promised (`content_web_page.txt`). */
	private async writeSite(game: Game, userId: number, address: string): Promise<string> {
		const site = siteOf(address);
		const path = address.slice(site.length);
		const mine = await db
			.select({ address: webPages.address, source: webPages.source })
			.from(webPages)
			.where(and(eq(webPages.gameId, game.id), or(like(webPages.source, `%${address}%`), like(webPages.address, `${site}%`))));
		// The line that brought you here, if a page you've seen has one
		const hint = mine
			.flatMap((p) => p.source.split('\n').map((line) => ({ line, from: p.address })))
			.filter(({ line }) => line.startsWith('LINK:'))
			.map(({ line, from }) => ({ parts: line.slice(5).split('|').map((s) => s.trim()), from }))
			.find(({ parts, from }) => toAddress(parts[0], from) === address);
		const front = path ? mine.find((p) => p.address === site)?.source : undefined;
		const known = SITES.filter((s) => s.category !== null)
			.map((s) => ({ s, at: Math.random() }))
			.sort((a, b) => a.at - b.at)
			.slice(0, 4)
			.map(({ s }) => s.address);
		const text = await this.write(userId, 'content-web_page', address, 'content_web_page', {
			city: game.cityName,
			address,
			hint: hint ? hint.parts.slice(1).filter(Boolean).join('. ') : '',
			front: front ?? '',
			kind: pick(SITE_KINDS),
			places: LOCATIONS.filter((l) => l.isPublic).map((l) => l.name).join(', '),
			known: known.join(', ')
		});
		const source = onlyPage(text);
		if (parsePage(source, address).blocks.length === 0) throw new Error('The page came back empty');
		return this.keep(game, address, source);
	}

	// ── Search ─────────────────────────────────────────────────────────────

	/** What Fetch finds: authored pages you could reach, by how well they fit, and pages you've been to. */
	private async hits(game: Game, query: string): Promise<(WebLink & { note: string })[]> {
		const words = query.split('-').filter((w) => w.length > 1);
		if (words.length === 0) return [];
		const disallowed = searchText(`${WEB_HOME}/robots`);
		const found: { score: number; hit: WebLink & { note: string } }[] = [];
		const consider = (address: string, source: string, note: string) => {
			const page = parsePage(source || `TITLE: ${address}`, address);
			const text = source.toLowerCase().replace(/^\/\/.*$/gm, '');
			let score = 0;
			for (const word of words) {
				if (address.includes(word)) score += 5;
				if (page.title.toLowerCase().includes(word)) score += 4;
				if (new RegExp(`\\b${word}`).test(text)) score += 1;
				if (note.toLowerCase().includes(word)) score += 1;
			}
			// The line it's found in, else what the site says of itself
			const said = (spans: { text: string }[]) => spans.map((s) => s.text).join('');
			const lines = page.blocks.flatMap((b) =>
				b.t === 'p' || b.t === 'quote' || b.t === 'post' ? [said(b.spans)] : b.t === 'list' ? b.items.map(said) : b.t === 'items' ? b.items.map((i) => `${i.name}. ${i.text}`) : []
			);
			const line = lines.find((l) => words.some((w) => l.toLowerCase().includes(w)));
			if (score > 0) found.push({ score, hit: { address, title: page.title, emoji: page.emoji, note: line ?? (page.tagline || note) } });
		};
		const fill = (text: string) => text.replace(/\{city\}/g, game.cityName).replace(/\{name\}/g, 'you').replace(/\{snails\}/g, String(SNAILS.length));
		for (const address of allPages()) {
			const site = SITES.find((s) => address === s.address || address.startsWith(`${s.address}/`))!;
			// Biscuit respects robots, and doesn't spoil the inside pages of the story
			if (new RegExp(`Disallow: ${address.replace(/[.]/g, '\\.')}(\\s|$)`, 'm').test(disallowed) || address.startsWith('laststop.city') || address.startsWith('waitingroom.city/')) continue;
			if (site.category === null && address !== site.address) continue;
			if (address === WEB_HOME) continue;
			consider(address, fill(searchText(address) || `TITLE: ${site.title ?? site.address}`), address === site.address ? site.blurb : '');
		}
		for (const page of await db.select().from(webPages).where(eq(webPages.gameId, game.id))) {
			if (!page.address.startsWith(SEARCH_PATH)) consider(page.address, page.source, '');
		}
		return found.sort((a, b) => b.score - a.score).slice(0, 8).map((f) => f.hit);
	}

	/** Sites that would turn up for a search if anybody had made them (`content_web_search.txt`), kept with the search. */
	async deeper(gameId: number, userId: number, address: string): Promise<{ results: (WebLink & { note: string })[] } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		if (!address.startsWith(SEARCH_PATH)) throw new GameActionError('Not a search', 400);
		const query = address.slice(SEARCH_PATH.length);
		const [kept] = await db.select().from(webPages).where(and(eq(webPages.gameId, gameId), eq(webPages.address, address))).limit(1);
		let source = kept?.source;
		if (!source) {
			try {
				source = await this.once(`${gameId}:${address}`, async () => {
					const text = await this.write(userId, 'content-web_search', query, 'content_web_search', {
						city: game.cityName,
						query: query.replace(/-/g, ' '),
						known: (await this.hits(game, query)).map((h) => `- ${h.address}: ${h.title}`).join('\n')
					});
					const lines = text
						.split('\n')
						.map((line) => line.replace(/^[\s\-*\d.)]+(?=[a-z0-9-]+\.)/i, '').replace(/[*`]/g, '').split('|').map((s) => s.trim()))
						.flatMap(([to, title, note]) => {
							const target = toAddress(to ?? '');
							return target && title && !isAuthored(target) ? [`LINK: ${target} | ${title} | ${note ?? ''}`] : [];
						});
					if (lines.length === 0) throw new Error('No results in the answer');
					return this.keep(game, address, lines.join('\n'));
				});
			} catch (error) {
				console.error(`🌐 Couldn't search further for "${query}":`, error instanceof Error ? error.message : error);
				throw new GameActionError('Biscuit came back with nothing else. The Content LLM finds the rest: check it in Settings, or try again.', 502);
			}
		}
		const links = parsePage(source, address).blocks.flatMap((b) => (b.t === 'links' ? b.items : []));
		return { results: links.map((l) => ({ address: l.to, title: l.label, emoji: '🌐', note: l.note })) };
	}

	// ── Homepages ──────────────────────────────────────────────────────────

	/** Library characters and their addresses: the name, with the id behind it when two share one. */
	private async residents(userId: number): Promise<{ character: Character; address: string }[]> {
		const library = await db.select().from(characters).where(eq(characters.userId, userId)).orderBy(asc(characters.id));
		const taken = new Set<string>();
		return library.map((character) => {
			let name = slug(character.name) || String(character.id);
			if (taken.has(name)) name = `${name}-${character.id}`;
			taken.add(name);
			return { character, address: `${HOMEPAGES}/~${name}` };
		});
	}

	/** Who you know in this life: in your phone, at work, or met. */
	private async known(game: Game): Promise<Set<number>> {
		const rows = await Promise.all([
			db.select({ id: contacts.characterId }).from(contacts).where(eq(contacts.gameId, game.id)),
			db.select({ id: coworkers.characterId }).from(coworkers).where(and(eq(coworkers.gameId, game.id), isNull(coworkers.leftDay))),
			db.select({ id: conversations.characterId }).from(conversations).where(eq(conversations.gameId, game.id))
		]);
		return new Set(rows.flat().flatMap((r) => (r.id === null ? [] : [r.id])));
	}

	/** A character's own page (`content_web_homepage.txt`), with their guestbook. Without the LLM: their bio, not kept. */
	private async homepage(game: Game, userId: number, address: string): Promise<{ source: string; uncharted: boolean }> {
		const who = (await this.residents(userId)).find((r) => r.address === address)?.character;
		if (!who) return { source: missing(address), uncharted: false };
		const guestbook = `---\n## Guestbook\nBOARD: guest:${who.id}`;
		try {
			const source = await this.once(`${game.id}:${address}`, async () => {
				const facts: string[] = [];
				const [job] = await db.select().from(coworkers).where(and(eq(coworkers.gameId, game.id), eq(coworkers.characterId, who.id), isNull(coworkers.leftDay))).limit(1);
				if (job) facts.push(`${who.name} works at ${getLocation(job.locationId).name}.`);
				const text = await this.write(userId, 'content-web_homepage', who.name, 'content_web_homepage', {
					char: who.name,
					city: game.cityName,
					description: about(who),
					facts: facts.join(' ')
				});
				const page = onlyPage(text);
				if (parsePage(page, address).blocks.length === 0) throw new Error('The page came back empty');
				return this.keep(game, address, `${page}\n${guestbook}`, who.id);
			});
			return { source, uncharted: true };
		} catch (error) {
			console.error(`🌐 Couldn't write ${who.name}'s homepage:`, error instanceof Error ? error.message : error);
			const bio = (await bioService.get(who.id)) || trimBio(descriptionOf(who), who.name);
			return { source: `TITLE: ${who.name}\nLOOK: geo\nEMOJI: 🚧\nSIGN: Under construction\n${bio.replace(/\s+/g, ' ')}\n${guestbook}`, uncharted: false };
		}
	}

	// ── What the page shows ────────────────────────────────────────────────

	private async view(game: Game, userId: number, address: string, source: string, uncharted: boolean): Promise<WebPageView> {
		const { title, tagline, look, emoji, blocks } = parsePage(source, address);
		const flags = await this.flags(game.id);
		let waiting = false;
		const fill = async (parts: Block[]): Promise<Block[]> => {
			const out: Block[] = [];
			for (const block of parts) {
				if (block.t === 'snail') out.push({ ...block, found: flags.has(`snail:${address}`) });
				// Taken already: the button's gone
				else if (block.t === 'claim' && flags.has(`claim:${block.key}`)) out.push({ t: 'sign', spans: [{ text: CLAIMS[block.key].said }] });
				else if (block.t === 'widget') out.push({ ...block, data: await this.widget(game, userId, block.name, address, flags) });
				else if (block.t === 'board') {
					const board = await this.board(game, userId, block.id);
					waiting ||= board?.waiting ?? false;
					out.push({ ...block, data: board?.view ?? null });
				} else if (block.t === 'split') out.push({ ...block, left: await fill(block.left), right: await fill(block.right) });
				else out.push(block);
			}
			return out;
		};
		return { title, tagline, look, emoji, blocks: await fill(blocks), address, source, uncharted, waiting };
	}

	private async widget(game: Game, userId: number, name: string, address: string, flags: Map<string, { value: string; at: number }>): Promise<unknown> {
		switch (name) {
			case 'search':
				return { fresh: await this.fresh(game) };
			case 'results':
				return { query: address.slice(SEARCH_PATH.length).replace(/-/g, ' '), hits: await this.hits(game, address.slice(SEARCH_PATH.length)) };
			case 'directory': {
				const been = new Set((await db.select({ address: webVisits.address }).from(webVisits).where(eq(webVisits.gameId, game.id))).map((v) => v.address));
				const link = (s: (typeof SITES)[number]) => ({
					address: s.address,
					title: (s.title ?? parsePage(searchText(s.address), s.address).title).replace(/\{city\}/g, game.cityName),
					blurb: s.blurb,
					been: been.has(s.address)
				});
				const unlisted = SITES.filter((s) => s.category === null);
				return {
					sections: CATEGORIES.map((c) => ({ label: c.label, sites: SITES.filter((s) => s.category === c.id).map(link) })),
					found: SITES.filter((s) => been.has(s.address)).length,
					total: SITES.length,
					unlisted: { found: unlisted.filter((s) => been.has(s.address)).map(link), total: unlisted.length },
					/** Sites nobody had written before you went there */
					uncharted: (await db.select({ address: webPages.address }).from(webPages).where(and(eq(webPages.gameId, game.id), isNull(webPages.characterId)))).filter(
						(p) => !p.address.startsWith(SEARCH_PATH) && !p.address.includes('/')
					).length
				};
			}
			case 'cams':
				return {
					cams: LOCATIONS.filter((l) => l.isPublic).map((l) => ({ id: l.id, name: l.name, image: sceneImage(l, game.hour), open: isOpenAt(l, game.hour), now: placeAt(l, game.hour) })),
					bus: game.hour >= 2 && game.hour < 4
				};
			case 'homepages': {
				const known = await this.known(game);
				const residents = await this.residents(userId);
				const made = new Set((await db.select({ id: webPages.characterId }).from(webPages).where(and(eq(webPages.gameId, game.id), isNotNull(webPages.characterId)))).map((p) => p.id));
				const show = ({ character: c, address: to }: (typeof residents)[number]) => ({ address: to, name: c.name, image: c.thumbnailData || c.imageData, been: made.has(c.id) });
				// Strangers take turns on the front page, a few each day
				const order = (id: number) => seeded('homepages', game.id, game.day, id)();
				const strangers = residents.filter((r) => !known.has(r.character.id)).sort((a, b) => order(a.character.id) - order(b.character.id));
				return { known: residents.filter((r) => known.has(r.character.id)).map(show), today: strangers.slice(0, 9).map(show) };
			}
			case 'duck':
				return { says: this.duckSays(game) };
			case 'button': {
				const presses = Number(flags.get('button')?.value ?? 0);
				return { presses, line: presses > 0 ? PRESSES[Math.min(presses, PRESSES.length) - 1] : null, done: presses >= PRESSES.length };
			}
			case 'rock': {
				const rock = flags.get('rock');
				return rock ? { name: rock.value, days: Math.floor((nowOf(game) - rock.at) / MINUTES_PER_DAY) } : null;
			}
			default:
				return null;
		}
	}

	/** What the duck knows about tomorrow. She's always right: it's worked out the way tomorrow will be. */
	private duckSays(game: Game): string[] {
		const day = game.day + 1;
		const says: string[] = [];
		const effect = newsEffect(game.id, day);
		if (effect === 'rain') says.push('Water, from above. A lot. She looks very pleased about it.');
		else if (effect === 'heatwave') says.push('Heat. She has shown us where the shade will be. Drink something.');
		else if (effect === 'strike') says.push('No buses. She walked across the road very slowly to make the point.');
		else says.push('Nothing falls from the sky tomorrow.');
		const holiday = holidayOn(day);
		if (holiday) says.push(`It's ${holiday.name}. She knew before we did.`);
		const event = upcomingEvents(day, 0, 1).find((e) => e.day === day)?.event;
		if (event) says.push(`People will go to ${getLocation(event.locationId).name}. There will be crumbs. (${event.name}.)`);
		return says;
	}

	/** The latest signed posts, for the front page of the search engine. */
	private async fresh(game: Game): Promise<{ address: string; who: string; text: string; when: string }[]> {
		const open = BOARDS.filter((b) => !b.anonymous).map((b) => b.id);
		const rows = await db
			.select({ post: webPosts, name: characters.name })
			.from(webPosts)
			.innerJoin(characters, eq(characters.id, webPosts.characterId))
			.where(and(eq(webPosts.gameId, game.id), eq(webPosts.pending, false), isNull(webPosts.parent), inArray(webPosts.board, open)))
			.orderBy(desc(webPosts.at))
			.limit(3);
		return rows.map(({ post, name }) => ({ address: `${boardSite(post.board)}`, who: name, text: post.subject || post.content, when: ago(nowOf(game), post.at) }));
	}

	// ── Boards ─────────────────────────────────────────────────────────────

	/** A board as it looks now: what's been written, newest first, among a few of the posts that come with it. */
	private async board(game: Game, userId: number, id: string): Promise<{ view: BoardView; waiting: boolean } | null> {
		const board = getBoard(id);
		if (!board) return null;
		const now = nowOf(game);
		const you = (await personaService.getActiveUserInfo(userId)).name;
		const rows = await db
			.select({ post: webPosts, name: characters.name, thumbnail: characters.thumbnailData, image: characters.imageData })
			.from(webPosts)
			.leftJoin(characters, eq(characters.id, webPosts.characterId))
			.where(and(eq(webPosts.gameId, game.id), eq(webPosts.board, id)))
			.orderBy(asc(webPosts.at), asc(webPosts.id));
		const shown = rows.filter((r) => !r.post.pending);
		const who = (r: (typeof rows)[number]) => {
			const yours = r.post.characterId === null;
			if (board.anonymous) return { author: yours ? 'You' : board.someone, image: null, yours };
			return { author: yours ? you : (r.name ?? board.someone), image: yours ? null : r.thumbnail || r.image, yours };
		};
		const repliesTo = (key: string) => shown.filter((r) => r.post.parent === key).map((r) => ({ id: r.post.id, ...who(r), content: r.post.content, when: ago(now, r.post.at) }));

		const written = shown
			.filter((r) => r.post.parent === null)
			.map((r) => ({
				at: r.post.at,
				view: {
					key: String(r.post.id),
					...who(r),
					subject: r.post.locationId && board.review ? getLocation(r.post.locationId).name : r.post.subject,
					content: r.post.content,
					stars: r.post.stars,
					when: ago(now, r.post.at),
					claimable: id === 'missed' && r.post.characterId !== null && r.post.answer === null,
					answer: r.post.answer,
					replies: repliesTo(String(r.post.id))
				} satisfies BoardPost
			}));
		// The posts that come with it take turns: which are up, and how old they are, changes by the week
		const week = Math.floor((game.day - 1) / 7);
		const order = (n: number) => seeded('board', id, game.id, week, n)();
		const seeds = board.seeds
			.map((seed, n) => ({ seed, n, order: order(n) }))
			.sort((a, b) => a.order - b.order)
			.slice(0, 5)
			.map(({ seed, n, order: o }) => {
				const at = absMinutes(week * 7 + 1, 0) - Math.round(o * 6 * MINUTES_PER_DAY);
				return {
					at,
					view: {
						key: `seed:${n}`,
						author: seed.author || board.someone,
						image: null,
						subject: seed.place ? getLocation(seed.place).name : (seed.subject ?? ''),
						content: seed.text,
						stars: seed.stars ?? null,
						when: ago(now, at),
						yours: false,
						claimable: id === 'missed',
						answer: null,
						replies: [...(seed.replies ?? []).map((r, i) => ({ id: -1 - i, author: r.author, image: null, content: r.text, when: '', yours: false })), ...repliesTo(`seed:${n}`)]
					} satisfies BoardPost
				};
			});
		const places = board.review ? LOCATIONS.filter((l) => l.isPublic).map((l) => ({ id: l.id, name: l.name })) : null;
		return {
			view: {
				id,
				compose: board.compose && { ...board.compose, subject: board.subject, places },
				replies: board.replies,
				posts: [...written, ...seeds].sort((a, b) => b.at - a.at).map((p) => p.view)
			},
			waiting: rows.some((r) => r.post.pending)
		};
	}

	/**
	 * Characters' posts due since you were last online, each on a board of its
	 * own choosing, written in the background and stamped when they fell due.
	 * Only `open` calls this: nobody writes anything while you're offline.
	 */
	private async charactersPost(game: Game, userId: number): Promise<void> {
		const now = nowOf(game);
		const gap = () => Math.round((WEB_POST_GAP_DAYS.min + Math.random() * (WEB_POST_GAP_DAYS.max - WEB_POST_GAP_DAYS.min)) * MINUTES_PER_DAY);
		const [state] = await db.select().from(webFlags).where(and(eq(webFlags.gameId, game.id), eq(webFlags.key, 'next-post'))).limit(1);
		// The first time, the city has been at it a little already
		let next = state ? Number(state.value) : now - Math.round(MINUTES_PER_DAY / 2);
		const due: number[] = [];
		while (next <= now) {
			due.push(next);
			next += gap();
		}
		if (due.length === 0) return;
		// Claimed first (compare-and-set), so opening it twice doesn't write them twice
		if (state) {
			const moved = await db.update(webFlags).set({ value: String(next) }).where(and(eq(webFlags.id, state.id), eq(webFlags.value, state.value))).returning({ id: webFlags.id });
			if (moved.length === 0) return;
		} else if (!(await this.flag(game, 'next-post', String(next)))) return;

		for (const at of due.slice(-WEB_POSTS_WAITING)) await this.characterPosts(game, userId, at);
	}

	private async characterPosts(game: Game, userId: number, at: number): Promise<void> {
		const library = await db.select().from(characters).where(eq(characters.userId, userId));
		const able = library.filter((c) => descriptionOf(c).trim());
		if (able.length === 0) return;
		const known = await this.known(game);
		// The people you know, about as often as everybody else together
		const familiar = able.filter((c) => known.has(c.id));
		const character = familiar.length > 0 && Math.random() < 0.5 ? pick(familiar) : pick(able);

		let roll = Math.random() * BOARDS.reduce((sum, b) => sum + b.weight, 0);
		const board = BOARDS.find((b) => (roll -= b.weight) < 0) ?? BOARDS[0];
		const values: typeof webPosts.$inferInsert = { gameId: game.id, board: board.id, characterId: character.id, at, pending: true };
		const vars: Record<string, string> = {};
		if (board.review) {
			const place = pick(LOCATIONS.filter((l) => l.isPublic && l.kind !== 'work'));
			// Mostly happy or cross: nobody writes in about an all right noodle
			values.stars = pick([1, 2, 2, 3, 4, 5, 5]);
			values.locationId = place.id;
			vars.stars = String(values.stars);
			vars.place = place.name;
			vars.place_description = place.description;
		} else if (board.id === 'missed') {
			const visits = await db.select().from(placeVisits).where(and(eq(placeVisits.gameId, game.id), gt(placeVisits.visits, 0)));
			const been = visits.map((v) => getLocation(v.locationId)).filter((l) => l.isPublic);
			values.aboutYou = !known.has(character.id) && been.length > 0 && Math.random() < MISSED_YOU_CHANCE;
			const place = pick(values.aboutYou ? been : LOCATIONS.filter((l) => l.isPublic));
			values.locationId = place.id;
			vars.place = place.name;
			vars.place_description = place.description;
			if (values.aboutYou) {
				const info = await personaService.getActiveUserInfo(userId);
				const job = jobFor(game);
				vars.you = [
					`They were wearing ${getOutfit(game.outfitId).looks}.`,
					info.description ? `Who they are (use only what a stranger could see or hear): ${info.description}` : '',
					job && job.locationId === place.id ? `They seem to work there.` : ''
				].filter(Boolean).join(' ');
				vars.seen = pick(['the other day', 'a few days ago', 'earlier this week']);
			} else vars.someone = 'yes';
		}
		const recent = await db
			.select({ content: webPosts.content })
			.from(webPosts)
			.where(and(eq(webPosts.gameId, game.id), eq(webPosts.board, board.id), eq(webPosts.pending, false), isNull(webPosts.parent)))
			.orderBy(desc(webPosts.id))
			.limit(4);
		const [row] = await db.insert(webPosts).values(values).returning();
		this.inBackground(row, async () => {
			const text = await this.write(userId, 'content-web_post', character.name, 'content_web_post', {
				char: character.name,
				board: board.about,
				anonymous: board.anonymous ? 'yes' : '',
				subject: board.subject ? 'yes' : '',
				description: about(character),
				kind: pick(board.kinds).replace(/\{\{char\}\}/g, character.name),
				recent: [...recent.map((r) => r.content), ...board.seeds.slice(0, 3).map((s) => s.text)].map((t) => `- ${t}`).join('\n'),
				...vars
			});
			if (!board.subject) return { content: unquote(text) };
			const subject = text.match(/^\**SUBJECT:?\**:?\s*(.+)$/im)?.[1] ?? '';
			const content = text.match(/^\**TEXT:?\**:?\s*([\s\S]+)$/im)?.[1] ?? text.replace(/^.*SUBJECT:.*$/im, '');
			return { subject: unquote(subject), content: unquote(content) };
		});
	}

	/** Write a post that's been put down as pending; if it can't be, it was never there. */
	private inBackground(row: WebPost, run: () => Promise<{ subject?: string; content: string }>): void {
		posting.add(row.id);
		run()
			.then(async (text) => {
				if (!text.content.trim()) throw new Error('empty post');
				await db.update(webPosts).set({ ...text, pending: false }).where(eq(webPosts.id, row.id));
			})
			.catch(async (error) => {
				console.error(`🌐 A post on ${row.board} couldn't be written:`, error instanceof Error ? error.message : error);
				await db.delete(webPosts).where(eq(webPosts.id, row.id));
			})
			.finally(() => posting.delete(row.id));
	}

	/** Write on a board, or answer a post there. Somebody usually answers. Takes no time. */
	async post(gameId: number, userId: number, input: { board: unknown; parent: unknown; subject: unknown; content: unknown; stars: unknown; place: unknown }): Promise<{ ok: true } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		const board = typeof input.board === 'string' ? getBoard(input.board) : null;
		if (!board?.compose) throw new GameActionError("You can't write there", 400);
		const content = typeof input.content === 'string' ? input.content.trim() : '';
		if (!content) throw new GameActionError('Write something first', 400);
		const subject = typeof input.subject === 'string' ? input.subject.trim() : '';

		let thread: { author: string; characterId: number | null; text: string } | null = null;
		let parent: string | null = null;
		if (typeof input.parent === 'string') {
			if (!board.replies) throw new GameActionError("You can't answer there", 400);
			parent = input.parent;
			const seed = parent.startsWith('seed:') ? board.seeds[Number(parent.slice(5))] : undefined;
			if (seed) thread = { author: seed.author, characterId: null, text: [seed.subject, seed.text].filter(Boolean).join(': ') };
			else {
				const [row] = await db.select().from(webPosts).where(and(eq(webPosts.id, Number(parent)), eq(webPosts.gameId, gameId), eq(webPosts.board, board.id), isNull(webPosts.parent))).limit(1);
				if (!row) throw new GameActionError("That post isn't there any more", 404);
				const [author] = row.characterId ? await db.select().from(characters).where(eq(characters.id, row.characterId)).limit(1) : [];
				thread = { author: author?.name ?? (await personaService.getActiveUserInfo(userId)).name, characterId: author?.id ?? null, text: [row.subject, row.content].filter(Boolean).join(': ') };
			}
		}
		const place = board.review && parent === null ? LOCATIONS.find((l) => l.id === input.place && l.isPublic) : undefined;
		const stars = Number(input.stars);
		if (board.review && parent === null && (!place || !Number.isInteger(stars) || stars < 1 || stars > 5)) throw new GameActionError('Pick a place and give it stars', 400);

		const [mine] = await db
			.insert(webPosts)
			.values({ gameId, board: board.id, parent, subject: board.subject && parent === null ? subject : '', content, stars: place ? stars : null, locationId: place?.id ?? null, at: nowOf(game) })
			.returning();

		// Who answers: whose guestbook or post it is, else somebody passing by. Nobody does where nobody signs
		const owner = /^guest:(\d+)$/.exec(board.id)?.[1];
		if (!owner && !board.replies) return { ok: true };
		const library = await db.select().from(characters).where(eq(characters.userId, userId));
		const theirs = library.find((c) => c.id === Number(owner ?? thread?.characterId));
		const answers = theirs ?? (library.length > 0 ? pick(library) : undefined);
		if (!answers || !descriptionOf(answers).trim()) return { ok: true };
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const knows = (await this.known(game)).has(answers.id);
		// A guestbook has no threads: the answer goes under as the next line. Elsewhere it joins the thread
		const [reply] = await db
			.insert(webPosts)
			.values({ gameId, board: board.id, parent: owner ? String(mine.id) : (parent ?? String(mine.id)), characterId: answers.id, at: nowOf(game), pending: true })
			.returning();
		this.inBackground(reply, async () => ({
			content: unquote(
				await this.write(userId, 'content-web_reply', answers.name, 'content_web_reply', {
					char: answers.name,
					user: userName,
					board: owner ? `the guestbook on ${answers.name}'s own homepage` : board.about,
					message: [place ? `${place.name}, ${stars} out of 5` : subject, content].filter(Boolean).join(': '),
					thread: thread ? `${thread.author}: ${thread.text}` : '',
					stance: [
						theirs && !owner ? `It's ${answers.name}'s own post.` : '',
						knows ? `${answers.name} knows ${userName} in person.` : `${answers.name} has never met ${userName}.`
					].filter(Boolean).join(' '),
					description: about(answers)
				})
			)
		}));
		return { ok: true };
	}

	/** Missed Connections: "that's me". Right, and they text you; wrong, and it's awkward. Takes no time. */
	async thatsMe(gameId: number, userId: number, key: unknown): Promise<{ right: boolean; said: string } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		const wrong = pick(["They wrote back. It wasn't you. They were nice about it.", 'They wrote back: "Sorry, no. But good luck?"', 'They wrote back with a photo of somebody who looks nothing like you.']);
		if (typeof key === 'string' && key.startsWith('seed:')) return { right: false, said: wrong };
		const [row] = await db.select().from(webPosts).where(and(eq(webPosts.id, Number(key)), eq(webPosts.gameId, gameId), eq(webPosts.board, 'missed'), isNotNull(webPosts.characterId))).limit(1);
		if (!row || row.answer !== null) throw new GameActionError("That one's been answered", 409);
		const [character] = await db.select().from(characters).where(eq(characters.id, row.characterId!)).limit(1);
		const already = await contactService.get(gameId, row.characterId!);
		// Blocked, or in your phone by now some other way: it goes nowhere
		const right = row.aboutYou && !already && !(await contactService.isBlocked(gameId, row.characterId!));
		const said = right ? `It was you. Their name is ${character.name}, and they have your number now.` : wrong;
		const claimed = await db.update(webPosts).set({ answer: said }).where(and(eq(webPosts.id, row.id), isNull(webPosts.answer))).returning({ id: webPosts.id });
		if (claimed.length === 0) throw new GameActionError("That one's been answered", 409);
		if (right) {
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			await contactService.addMatch(game, character.id, WEB_LOCATION_ID);
			await textService.notice(userId, character.id, `[${character.name} posted about ${userName} on Missed Connections: "${row.content}" ${userName} answered that it was them]`);
			await lifeService.log(game, 'dating', `Somebody on Missed Connections had written about you: ${character.name}. They're in your phone now.`, 'good');
		}
		return { right, said };
	}

	// ── What the sites do ──────────────────────────────────────────────────

	/** What's on a page has to be on it now, for you: the door may still be shut. */
	private async assertThere(game: Game, userId: number, address: string, line: RegExp): Promise<void> {
		await this.assertBeen(game, address);
		if (!line.test((await this.source(game, userId, address)).source)) throw new GameActionError('Nothing there', 409);
	}

	/** You have to have been to a page to do what's on it. */
	private async assertBeen(game: Game, address: string): Promise<void> {
		const [visit] = await db.select({ id: webVisits.id }).from(webVisits).where(and(eq(webVisits.gameId, game.id), eq(webVisits.address, address))).limit(1);
		if (!visit) throw new GameActionError('Not from here', 409);
	}

	private async pay(game: Game, amount: number, feed: string): Promise<void> {
		await db.update(games).set({ money: cents(game.money + amount), updatedAt: new Date() }).where(eq(games.id, game.id));
		await lifeService.log(game, 'computer', feed, 'good');
	}

	/** Something on a page, pressed: Norbert's snail, a button that pays, the red button, a rock. Takes no time. */
	async press(gameId: number, userId: number, what: unknown, input: { address?: unknown; key?: unknown; name?: unknown }): Promise<{ said: string } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		if (what === 'snail') {
			const address = String(input.address);
			if (!SNAILS.includes(address)) throw new GameActionError("There's no snail there", 400);
			await this.assertThere(game, userId, address, /^SNAIL$/m);
			if (!(await this.flag(game, `snail:${address}`))) throw new GameActionError("You've found this one", 409);
			const found = [...(await this.flags(gameId)).keys()].filter((k) => k.startsWith('snail:')).length;
			if (found < SNAILS.length || !(await this.flag(game, 'snails-done'))) return { said: `You found Doreen. That's ${found} of ${SNAILS.length}.` };
			await this.pay(game, SNAIL_PRIZE, `Found all of Norbert's snails. He sent ${formatMoney(SNAIL_PRIZE)}, and a drawing of one.`);
			await mailService.send(game, userId, {
				mailId: 'web-snails',
				from: 'Norbert',
				address: 'norbert@repository.city',
				subject: 'You found her',
				body: "Dear {name},\n\nAll of them. I checked twice. The only other person who ever did it was eight, and she had a summer.\n\nThe prize is in your account. It's what I'd put by for a new roof on the snail house, but Doreen says she'd rather somebody had it who looks at things properly.\n\nYou're on the wall now. If you ever make a site, send me the address. I'll put it on the list without even looking.\n\nWell. I'll look. But I'll put it on.\n\nNorbert"
			});
			return { said: `That was the last one. Norbert has sent you ${formatMoney(SNAIL_PRIZE)}, and a mail.` };
		}
		if (what === 'claim') {
			const claim = CLAIMS[String(input.key)];
			if (!claim) throw new GameActionError('Nothing there', 400);
			await this.assertThere(game, userId, claim.address, /^CLAIM:/m);
			if (!(await this.flag(game, `claim:${String(input.key)}`))) throw new GameActionError('Only once', 409);
			await this.pay(game, claim.pays, claim.feed);
			return { said: claim.said };
		}
		if (what === 'button') {
			await this.flag(game, 'button', '0');
			const presses = Number((await this.flags(gameId)).get('button')!.value) + 1;
			await db.update(webFlags).set({ value: String(presses) }).where(and(eq(webFlags.gameId, gameId), eq(webFlags.key, 'button')));
			if (presses === PRESSES.length) {
				await mailService.send(game, userId, {
					mailId: 'web-button',
					from: 'Ana & Tom',
					address: 'us@donotpress.city',
					subject: 'You are invited',
					body: "Dear {name},\n\nYou don't know us. We don't really know you either, but the man who owns the button says you pressed it 23 times when it said not to.\n\nWe'd like you to have a slice of the cake. It's in the post. It may not survive.\n\nPlease don't press it on the day. There'll be candles.\n\nAna & Tom"
				});
			}
			return { said: PRESSES[Math.min(presses, PRESSES.length) - 1] };
		}
		if (what === 'rock') {
			const name = typeof input.name === 'string' ? input.name.trim() : '';
			if (!name) throw new GameActionError('It needs a name', 400);
			if (!(await this.flag(game, 'rock', name))) throw new GameActionError('You have a rock already', 409);
			for (const letter of ROCK_LETTERS) {
				const gift = letter === ROCK_LETTERS.at(-1);
				await mailService.send(game, userId, {
					mailId: gift ? 'web-rock-gift' : 'web-rock',
					from: name,
					address: 'rocks@adoptarock.city',
					subject: letter.subject,
					body: letter.body.replace(/\{rock\}/g, () => name),
					at: nowOf(game) + Math.round(letter.days * MINUTES_PER_DAY),
					...(gift ? { pays: ROCK_GIFT } : {})
				});
			}
			return { said: `${name} is yours. It hasn't moved. It's thrilled.` };
		}
		throw new GameActionError('Nothing there', 400);
	}

	/** Answer a page's question; right, and it says where to go. Takes no time. */
	async answer(gameId: number, userId: number, key: unknown, given: unknown): Promise<{ said: string; to: string | null } | null> {
		const game = await this.at(gameId, userId);
		if (!game) return null;
		const question = ANSWERS[String(key)];
		if (!question) throw new GameActionError('Nobody asked', 400);
		await this.assertBeen(game, question.address);
		if (typeof given !== 'string' || !question.right.test(given)) return { said: question.wrong, to: null };
		if (await this.flag(game, String(key))) {
			await this.pay(game, FARE_REFUND, `Found line 0 on the web, and told the driver about the umbrella. He refunded your fare: ${formatMoney(FARE_REFUND)}.`);
			await mailService.send(game, userId, {
				mailId: 'web-ines',
				from: 'Ines',
				address: 'ines@homepages.city',
				subject: 'the umbrella',
				body: "Dear {name},\n\nThe man at lost property gave me your name. He wasn't supposed to.\n\nI don't know what you said or who you said it to. I've stopped needing to know how. It's in the hall. I keep going to look at it.\n\nI've changed my page. I hadn't touched it in eleven years, and I had to guess my own password. It was his birthday.\n\nIf you're ever on the N3 on a Friday, there are sandwiches. Cheese.\n\nInes",
				at: nowOf(game) + Math.round(MINUTES_PER_DAY / 2)
			});
		}
		return { said: 'The doors open.', to: question.to };
	}
}

/** What the model wrote from its first line of the format on, without a preamble or a code fence. */
function onlyPage(text: string): string {
	const lines = text.replace(/```\w*/g, '').split('\n');
	const start = lines.findIndex((l) => /^\**(TITLE|LOOK|EMOJI|TAGLINE)\b/.test(l.trim()));
	// Only the format: what makes an authored page do things isn't for the model to use
	return lines
		.slice(Math.max(0, start))
		.filter((l) => !/^\s*\**(WIDGET|BOARD|CLAIM|ASK|SNAIL|LEARN|PIC)\b/.test(l))
		.join('\n')
		.trim();
}

const unquote = (text: string) => text.trim().replace(/^["“']|["”']$/g, '').trim();

const missing = (address: string) => `TITLE: Not here
LOOK: plain
EMOJI: 🕳️
# There's no page here
${siteOf(address)} is real, but this bit of it isn't. Maybe it was once.
LINK: ${siteOf(address)} | Back to the front page |
LINK: repository.city | The Repository | Norbert will know where to go`;

/** Where a board is. */
const boardSite = (board: string) => SITES.find((s) => Object.values(s.pages).some((p) => typeof p === 'string' && p.includes(`BOARD: ${board}`)))?.address ?? WEB_HOME;

/** How long ago, the way a site would say it. */
function ago(now: number, at: number): string {
	const minutes = Math.max(0, now - at);
	if (minutes < 5) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	if (minutes < MINUTES_PER_DAY) return `${Math.floor(minutes / 60)} h ago`;
	const days = Math.floor(minutes / MINUTES_PER_DAY);
	return days === 1 ? 'yesterday' : `${days} days ago`;
}

export const webService = new WebService();
