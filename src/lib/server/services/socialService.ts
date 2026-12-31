import fs from 'fs/promises';
import path from 'path';
import { db } from '../db';
import { blockedContacts, characterDrama, characters, contacts, datingBios, games, messages, socialComments, socialFollows, socialLikes, socialPosts, users } from '../db/schema';
import type { Character, Game, SocialFollow, SocialPost } from '../db/schema';
import type { PostKind } from '$lib/game/lens';
import { and, desc, eq, gt, inArray, isNull, ne, or } from 'drizzle-orm';
import { gameService } from './gameService';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { personaService } from './personaService';
import { peopleService } from './peopleService';
import { tieService } from './tieService';
import { hackGrudgeLine, knowsYouHacked } from './hackTalk';
import { contactService } from './contactService';
import { textService } from './textService';
import { imageTagGenerationService } from './imageTagGenerationService';
import { sdService } from './sdService';
import { sdSettingsService } from './sdSettingsService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { processConditionals } from '../llm';
import { readPrompt } from '../prompts';
import { absMinutes } from '$lib/game/jobs';
import { DAYS_PER_WEEK, MINUTES_PER_DAY, MINUTES_PER_HOUR, addMinutes, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
import { getLocation, placeAt } from '$lib/game/city';
import { formatMoney } from '$lib/game/money';
import { headlineText, seeded, weatherLine } from '$lib/game/news';
import { eventsOn } from '$lib/game/events';
import { seasonLine } from '$lib/game/seasons';
import { holidayLine } from '$lib/game/holidays';
import { skillLevel } from '$lib/game/skills';
import { HACK_POST_CHANCE, HACK_POST_LINES, type HackNews } from '$lib/game/hacking';
import { relationshipLevel } from '$lib/game/people';
import {
	CAPTION_MAX,
	COMMENT_RELATIONSHIP_POINTS,
	COMMENT_REPLY_CHANCE,
	INFLUENCER_TIERS,
	LENS_LOCATION_ID,
	NPC_POST_LIKES,
	POST_LIKE_SHARE,
	POSTING_HOURS,
	CHARACTER_POSTS_PER_DAY,
	SOCIAL_APP_NAME,
	STRANGER_COMMENT_CHANCE,
	TEMPLATE_POSTS,
	TEMPLATE_REPLIES,
	followersFor,
	influencerTier,
	postingPlaces,
	strangersFor,
	trimBio
} from '$lib/game/apps';
import {
	BIO_MAX,
	FOLLOW_BACK_ON_POST,
	FRIEND_COMMENT_CHANCE,
	PHOTO_POST_CHANCE,
	SUGGESTED_ACCOUNTS,
	TAG_IN_POST_CHANCE,
	TEMPLATE_COMMENTS,
	accountCounts,
	followBackChance,
	followerCommentChance,
	MUTUAL_MESSAGE_CHANCE_PER_DAY,
	friendLikeChance,
	NPC_FRIEND_COMMENT_CHANCE,
	NPC_FRIEND_LIKE_CHANCE,
	PUBLIC_POST_DAYS,
	areMutuals,
	pickPostKind,
	postKindLine,
	COMMENT_SHAPES,
	POST_LENGTHS,
	RECENT_POSTS_SHOWN,
	REPLY_HALF_LIFE,
	WRITE_TRIES,
	growthShare,
	handleFor,
	postPhoto,
	reactionDelay,
	stamp,
	trendIn,
	trendingTags,
	type LensNotice,
	type Trend
} from '$lib/game/lens';
import {
	DRAMA_ANSWER_BACK_CHANCE,
	DRAMA_ANSWER_CHANCE,
	DRAMA_POST_LINES,
	RIVAL_COMMENT_CHANCE,
	isFriendly,
	isHostile,
	type DramaItem
} from '$lib/game/drama';

const IMAGES_DIR = 'data/images';

/** A comment as the feed shows it. */
export interface FeedComment {
	id: number;
	/** Null = you. */
	characterId: number | null;
	name: string | null;
	content: string;
	day: number;
	hour: number;
	minute: number;
}

/** A post as the feed shows it. */
export interface FeedPost {
	id: number;
	/** Null = your own post. */
	characterId: number | null;
	name: string | null;
	image: string | null;
	place: string;
	/** The photo (of them, or the place's art at that hour), or null for a text post. */
	photo: string | null;
	/** The photo is of them (Lens Photos), so it isn't cut to the shape of the place's art. */
	portrait: boolean;
	content: string;
	day: number;
	hour: number;
	minute: number;
	/** Everyone's likes, the named ones included (and yours on theirs). */
	likes: number;
	liked: boolean;
	/** People you know who liked it (your posts): names, newest first. */
	likedBy: { characterId: number; name: string }[];
	followersGained: number;
	/** In your home feed (yours, your contacts', people you follow); the rest show on profiles, Explore and tags. */
	inFeed: boolean;
	comments: FeedComment[];
}

/** Someone's Lens account as the app shows it. */
export interface LensAccount {
	characterId: number;
	name: string;
	image: string | null;
	handle: string;
	bio: string;
	followers: number;
	following: number;
	/** In your phone: you follow each other without asking. */
	isContact: boolean;
	/** How close you are, for contacts ("Friend"). */
	closeness: string | null;
	youFollow: boolean;
	followsYou: boolean;
}

/** You, as your profile shows you. */
export interface LensMe {
	name: string;
	image: string | null;
	handle: string;
	bio: string;
	followers: number;
	following: number;
}

export interface LensView {
	me: LensMe;
	posts: FeedPost[];
	accounts: LensAccount[];
	/** Accounts to follow (ids into `accounts`), a fresh set each day. */
	suggested: number[];
	trends: Trend[];
	/** What has been going on between characters lately, newest first. */
	drama: DramaItem[];
	notices: LensNotice[];
}

type Poster = Pick<Character, 'id' | 'name' | 'description' | 'cardData'>;
type At = { day: number; hour: number; minute: number };

function cardOf(character: Pick<Character, 'cardData'>): Record<string, unknown> {
	try {
		const parsed = JSON.parse(character.cardData);
		return parsed.data ?? parsed;
	} catch {
		return {};
	}
}

function descriptionOf(character: Poster): string {
	const card = cardOf(character);
	return (character.description || (typeof card.description === 'string' ? card.description : '')).replace(/\{\{char\}\}/gi, character.name);
}

function pick<T>(list: readonly T[]): T {
	return list[Math.floor(Math.random() * list.length)];
}

/** Conditionals, then every `{{name}}`, values inserted as they are. */
function fillPrompt(template: string, vars: Record<string, string>): string {
	return processConditionals(template, vars).replace(/\{\{(\w+)\}\}/g, (m, name) => (name in vars ? vars[name] : m));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const nowOf = (game: Pick<Game, 'day' | 'hour' | 'minute'>): At => ({ day: game.day, hour: game.hour, minute: game.minute });
/** A moment some way after now, when someone gets round to reacting (`reactionDelay`). */
const later = (from: At, halfLife?: number): At => addMinutes(from.day, from.hour, from.minute, reactionDelay(Math.random(), halfLife));
const byTime = (a: At, b: At) => absMinutes(a.day, a.hour, a.minute) - absMinutes(b.day, b.hour, b.minute);
/** `n` such moments, earliest first: comments are written in the order they come in, so each can see the ones before it. */
const laterEach = (n: number, from: At): At[] => Array.from({ length: n }, () => later(from)).sort(byTime);
const due = (at: At, now: number) => absMinutes(at.day, at.hour, at.minute) <= now;
/** They follow you back as of `now` (a follow-back is stamped when it arrives, which can be later). */
const followsYouBy = (f: Pick<SocialFollow, 'followsYou' | 'followedDay' | 'followedHour' | 'followedMinute'>, now: number) =>
	f.followsYou && (f.followedDay === null || absMinutes(f.followedDay, f.followedHour ?? 0, f.followedMinute ?? 0) <= now);

/**
 * Lens, the social app: a feed of photo and text posts, people to follow,
 * today's trending tags, notifications and profiles.
 *
 * Your contacts and the strangers you follow post about their day (the
 * `social` catch-up, written by the Content LLM in the background and hidden
 * until it's done; one it can't write is dropped); you like and comment, follow
 * people you haven't met, and once someone follows you back you can message
 * them, which puts them in your phone. Your own posts gain followers from what
 * shows about your life (`postReach`, plus a photo and a trending tag), and
 * the people who know you like and comment on them. Enough followers pay a
 * weekly influencer income. Nothing here takes time.
 */
class SocialService {
	private loggedLlmFailure = false;
	/** Posts and comments being written right now (`post:<id>`, `comment:<id>`). */
	private writing = new Map<string, Promise<void>>();
	/** The last thing lined up in each queue (`writeInTurn`), for the next one to wait on. */
	private lastInLine = new Map<string, Promise<void>>();

	/** Log the first Content LLM failure of a run; later ones stay quiet. */
	private llmFailed(what: string, error: unknown): void {
		if (this.loggedLlmFailure) return;
		this.loggedLlmFailure = true;
		console.error(`📸 Lens ${what}: the Content LLM failed, dropping what it couldn't write:`, error instanceof Error ? error.message : error);
	}

	/**
	 * Have the Content LLM write something that's hidden until it's done
	 * (`pending`): up to WRITE_TRIES tries, then it's dropped. The templated
	 * line it was saved with never shows: shared by everyone, it read as
	 * copy-paste. Once at a time per item, and not before `after` is done.
	 */
	private write(key: string, what: string, run: () => Promise<void>, giveUp: () => Promise<unknown>, after?: Promise<void>): void {
		if (this.writing.has(key)) return;
		const job = (async () => {
			await after;
			let lastError: unknown;
			for (let i = 0; i < WRITE_TRIES; i++) {
				try {
					await run();
					return;
				} catch (error) {
					lastError = error;
				}
			}
			this.llmFailed(what, lastError);
			await giveUp();
		})()
			.catch((error) => console.error(`📸 Lens ${what}:`, error))
			.finally(() => this.writing.delete(key));
		this.writing.set(key, job);
	}

	/** `write`, after whatever was lined up in `queue` before it (or after `first`, when nothing was). */
	private writeInTurn(queue: string, key: string, what: string, run: () => Promise<void>, giveUp: () => Promise<unknown>, first?: Promise<void>): void {
		if (this.writing.has(key)) return;
		this.write(key, what, run, giveUp, this.lastInLine.get(queue) ?? first);
		const job = this.writing.get(key)!;
		this.lastInLine.set(queue, job);
		job.finally(() => {
			if (this.lastInLine.get(queue) === job) this.lastInLine.delete(queue);
		});
	}

	/**
	 * A character's posts are written one at a time: a long stretch of time can
	 * bring several, and each is shown the ones before it so as not to repeat them.
	 */
	private writePostLater(game: Game, userId: number, character: Poster, post: SocialPost, tag: string, kind: PostKind, other: string): void {
		this.writeInTurn(
			`posts:${game.id}:${character.id}`,
			`post:${post.id}`,
			'post',
			() => this.writePost(game, userId, character, post, tag, kind, other),
			() => db.delete(socialPosts).where(eq(socialPosts.id, post.id))
		);
	}

	/**
	 * Comments wait for their post to be written (until then it holds a
	 * templated line, which isn't what they're commenting on), and for the
	 * comment before them, so each sees what the others said.
	 */
	private writeCommentLater(userId: number, posterName: string, character: Character, postId: number, commentId: number): void {
		this.writeInTurn(
			`comments:${postId}`,
			`comment:${commentId}`,
			'comment',
			() => this.writeComment(userId, posterName, character, postId, commentId),
			() => db.delete(socialComments).where(eq(socialComments.id, commentId)),
			this.writing.get(`post:${postId}`)
		);
	}

	/**
	 * Start again on anything still `pending` that nothing is writing (the
	 * server stopped mid-write): posts get a fresh kind, comments their poster.
	 */
	private async retryPending(game: Game, userId: number): Promise<void> {
		const posts = await db
			.select()
			.from(socialPosts)
			.where(and(eq(socialPosts.gameId, game.id), eq(socialPosts.pending, true)));
		const comments = await db
			.select({ comment: socialComments, post: socialPosts })
			.from(socialComments)
			.innerJoin(socialPosts, eq(socialComments.postId, socialPosts.id))
			.where(and(eq(socialPosts.gameId, game.id), eq(socialComments.pending, true)));
		const stale = posts.filter((p) => !this.writing.has(`post:${p.id}`) && p.characterId !== null);
		const staleComments = comments.filter((c) => !this.writing.has(`comment:${c.comment.id}`) && c.comment.characterId !== null);
		if (stale.length === 0 && staleComments.length === 0) return;
		const library = await db.select().from(characters).where(eq(characters.userId, userId));
		const byId = new Map(library.map((c) => [c.id, c]));
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const dramaOf = await tieService.byPost(stale.map((p) => p.id));
		for (const post of stale) {
			const character = byId.get(post.characterId!);
			if (!character) continue;
			const tag = post.content.match(/(#\w+)$/)?.[1] ?? '';
			const drama = dramaOf.get(post.id);
			this.writePostLater(game, userId, character, post, tag, drama ? this.dramaKind(drama) : pickPostKind(post.photo), drama?.otherName ?? '');
		}
		for (const { comment, post } of staleComments) {
			const character = byId.get(comment.characterId!);
			if (!character) continue;
			const posterName = post.characterId === null ? userName : (byId.get(post.characterId)?.name ?? '');
			this.writeCommentLater(userId, posterName, character, post.id, comment.id);
		}
	}

	/** The contacts in this life, with how close you are. */
	private async contactRows(gameId: number) {
		return db
			.select({ characterId: contacts.characterId, relationship: contacts.relationship })
			.from(contacts)
			.where(eq(contacts.gameId, gameId));
	}

	private async followRows(gameId: number) {
		return db.select().from(socialFollows).where(eq(socialFollows.gameId, gameId));
	}

	/** Everyone whose posts reach your feed: your contacts and the accounts you follow. */
	private async feedPeople(gameId: number): Promise<Set<number>> {
		const ids = new Set((await this.contactRows(gameId)).map((c) => c.characterId));
		for (const f of await this.followRows(gameId)) if (f.youFollow) ids.add(f.characterId);
		return ids;
	}

	/** Everything the app shows, in one go. */
	async view(game: Game, userId: number): Promise<LensView> {
		const user = await personaService.getActiveUserInfo(userId);
		const now = absMinutes(game.day, game.hour, game.minute);
		const contactList = await this.contactRows(game.id);
		const follows = await this.followRows(game.id);
		const contactIds = new Map(contactList.map((c) => [c.characterId, c.relationship]));
		const followOf = new Map(follows.map((f) => [f.characterId, f]));
		const inFeed = new Set<number>(contactIds.keys());
		for (const f of follows) if (f.youFollow) inFeed.add(f.characterId);

		// The feed: yours and theirs, newest first
		const postRows = await db
			.select()
			.from(socialPosts)
			.where(and(eq(socialPosts.gameId, game.id), eq(socialPosts.pending, false)))
			.orderBy(desc(socialPosts.day), desc(socialPosts.hour), desc(socialPosts.minute), desc(socialPosts.id));
		// Your feed, plus everyone else's recent posts for their profiles, Explore and tags
		const feedOf = (p: SocialPost) => p.characterId === null || inFeed.has(p.characterId);
		// One stamped later than now (`postHack`) isn't up yet
		const visible = postRows.filter((p) => due(p, now) && (feedOf(p) || p.day > game.day - PUBLIC_POST_DAYS));
		const postIds = visible.map((p) => p.id);
		const commentRows = postIds.length
			? (
					await db
						.select()
						.from(socialComments)
						.where(and(inArray(socialComments.postId, postIds), eq(socialComments.pending, false)))
						.orderBy(socialComments.id)
				)
					.filter((c) => due(c, now))
					.sort((a, b) => byTime(a, b) || a.id - b.id)
			: [];
		// Likes and comments still on their way (stamped later than now) don't show yet
		const likeRows = postIds.length
			? (await db.select().from(socialLikes).where(inArray(socialLikes.postId, postIds)).orderBy(desc(socialLikes.id))).filter((l) => due(l, now))
			: [];

		// Suggestions: library characters not in your phone and not followed, in a fresh order each day
		const library = await db
			.select({ id: characters.id, name: characters.name })
			.from(characters)
			.where(eq(characters.userId, userId));
		const candidates = library.filter((c) => !contactIds.has(c.id) && !followOf.get(c.id)?.youFollow);
		const order = new Map(candidates.map((c) => [c.id, seeded('lens-suggest', game.id, game.day, c.id)()]));
		const suggested = candidates
			.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
			.slice(0, SUGGESTED_ACCOUNTS)
			.map((c) => c.id);

		// What's been going on between characters
		const shownPosts = new Set(postIds);
		const drama = (await tieService.talk(game)).map((d) => ({ ...d, postId: d.postId !== null && shownPosts.has(d.postId) ? d.postId : null }));

		// Every account the app might show: feed people, posters, followers, commenters, likers, suggestions
		const accountIds = new Set<number>([...inFeed, ...follows.map((f) => f.characterId), ...suggested]);
		for (const p of visible) if (p.characterId !== null) accountIds.add(p.characterId);
		for (const c of commentRows) if (c.characterId !== null) accountIds.add(c.characterId);
		for (const l of likeRows) accountIds.add(l.characterId);
		for (const d of drama) accountIds.add(d.characterId).add(d.otherId);
		const people = accountIds.size
			? await db
					.select({
						id: characters.id,
						name: characters.name,
						description: characters.description,
						cardData: characters.cardData,
						image: characters.imageData,
						thumbnail: characters.thumbnailData
					})
					.from(characters)
					.where(inArray(characters.id, [...accountIds]))
			: [];
		const bios = people.length
			? new Map((await db.select().from(datingBios).where(inArray(datingBios.characterId, people.map((p) => p.id)))).map((b) => [b.characterId, b.bio]))
			: new Map<number, string>();
		const byId = new Map(people.map((p) => [p.id, p]));
		const accounts: LensAccount[] = people.map((p) => {
			const follow = followOf.get(p.id);
			const isContact = contactIds.has(p.id);
			const counts = accountCounts(game.id, p.id);
			const youFollow = isContact || !!follow?.youFollow;
			return {
				characterId: p.id,
				name: p.name,
				image: p.thumbnail || p.image,
				handle: handleFor(p.name, p.id),
				bio: bios.get(p.id) ?? trimBio(descriptionOf(p), p.name),
				followers: counts.followers + (youFollow ? 1 : 0),
				following: counts.following + (isContact || (follow && followsYouBy(follow, now)) ? 1 : 0),
				isContact,
				closeness: isContact ? relationshipLevel(contactIds.get(p.id) ?? 0).label : null,
				youFollow,
				followsYou: isContact || (!!follow && followsYouBy(follow, now))
			};
		});

		const nameOf = (id: number | null) => (id === null ? user.name : (byId.get(id)?.name ?? 'Someone'));
		const imageOf = (id: number) => {
			const p = byId.get(id);
			return p ? p.thumbnail || p.image : null;
		};
		const posts: FeedPost[] = visible.map((post) => {
			const named = likeRows.filter((l) => l.postId === post.id);
			return {
				id: post.id,
				characterId: post.characterId,
				name: nameOf(post.characterId),
				image: post.characterId === null ? user.avatarData : imageOf(post.characterId),
				place: getLocation(post.locationId).name,
				photo: post.image ?? (post.photo ? postPhoto(post.locationId, post.hour) : null),
				portrait: post.image !== null,
				content: post.content,
				day: post.day,
				hour: post.hour,
				minute: post.minute,
				likes: post.likes + named.length + (post.liked ? 1 : 0),
				liked: post.liked,
				likedBy: named.map((l) => ({ characterId: l.characterId, name: nameOf(l.characterId) })),
				followersGained: post.followersGained,
				inFeed: feedOf(post),
				comments: commentRows
					.filter((c) => c.postId === post.id)
					.map((c) => ({
						id: c.id,
						characterId: c.characterId,
						name: c.characterId === null ? null : nameOf(c.characterId),
						content: c.content,
						day: c.day,
						hour: c.hour,
						minute: c.minute
					}))
			};
		});

		// Notifications: likes and comments on your posts, replies to your comments, follow-backs
		const notices: LensNotice[] = [];
		const mine = new Set(visible.filter((p) => p.characterId === null).map((p) => p.id));
		for (const l of likeRows) {
			if (!mine.has(l.postId)) continue;
			notices.push({ kind: 'like', characterId: l.characterId, name: nameOf(l.characterId), image: imageOf(l.characterId), postId: l.postId, text: null, day: l.day, hour: l.hour, minute: l.minute });
		}
		// Your first comment under each post (rows are in order): what the poster says after it is to you
		const youCommented = new Map<number, number>();
		for (const c of commentRows) if (c.characterId === null && !youCommented.has(c.postId)) youCommented.set(c.postId, c.id);
		const ownerOf = new Map(visible.map((p) => [p.id, p.characterId]));
		for (const c of commentRows) {
			if (c.characterId === null) continue;
			// A reply is the poster answering under a post you commented on (not their friends chiming in)
			const kind = mine.has(c.postId) ? 'comment' : c.id > (youCommented.get(c.postId) ?? Infinity) && ownerOf.get(c.postId) === c.characterId ? 'reply' : null;
			if (!kind) continue;
			notices.push({ kind, characterId: c.characterId, name: nameOf(c.characterId), image: imageOf(c.characterId), postId: c.postId, text: c.content, day: c.day, hour: c.hour, minute: c.minute });
		}
		for (const f of follows) {
			if (!followsYouBy(f, now) || f.followedDay === null) continue;
			notices.push({ kind: 'follow', characterId: f.characterId, name: nameOf(f.characterId), image: imageOf(f.characterId), postId: null, text: null, day: f.followedDay, hour: f.followedHour ?? 0, minute: f.followedMinute ?? 0 });
		}
		notices.sort((a, b) => stamp(b.day, b.hour, b.minute) - stamp(a.day, a.hour, a.minute));

		return {
			me: {
				name: user.name,
				image: user.avatarData,
				handle: handleFor(user.name, null),
				bio: game.lensBio,
				followers: game.followers,
				following: inFeed.size
			},
			posts,
			accounts,
			suggested,
			trends: trendingTags(game.id, game.day, game.cityName),
			drama,
			notices
		};
	}

	/**
	 * Someone's post at `at`: a templated line now (maybe with a photo and one
	 * of the day's trending tags), rewritten by the Content LLM in the
	 * background (`content_social_post.txt`) when it can.
	 */
	async postFor(game: Game, userId: number, character: Poster, at: At): Promise<void> {
		const places = postingPlaces(at.hour);
		if (places.length === 0) return;
		const place = pick(places);
		const trends = trendingTags(game.id, at.day, game.cityName);
		const photo = postPhoto(place.id, at.hour) !== null && Math.random() < PHOTO_POST_CHANCE;
		const kind = pickPostKind(photo);
		// The trends are the city's day, so they only go with posts about it
		const tag = kind.here && trends.length > 0 && Math.random() < TAG_IN_POST_CHANCE ? pick(trends).tag : '';
		const line = pick(TEMPLATE_POSTS[phaseAt(at.hour).id]).replace('{place}', place.name);
		const [post] = await db
			.insert(socialPosts)
			.values({
				gameId: game.id,
				characterId: character.id,
				locationId: place.id,
				content: tag ? `${line} ${tag}` : line,
				...at,
				likesTarget: Math.floor(Math.random() * (NPC_POST_LIKES + 1)),
				photo,
				pending: true
			})
			.returning();
		this.writePostLater(game, userId, character, post, tag, kind, '');
		await this.mutualsReact(game, userId, character, post);
	}

	/** What a post about something between two characters is, for the writer. */
	private dramaKind(drama: DramaItem): PostKind {
		return { id: 'drama', weight: 0, photo: false, here: true, line: `${DRAMA_POST_LINES[drama.tone].replace(/\{\{char\}\}/g, drama.name)}\nWHAT HAPPENED: ${drama.text}` };
	}

	/**
	 * Something happened between two characters (dramaService) and one of them
	 * posts about it: the other may answer under it and get an answer back, and
	 * their friends and rivals weigh in as on any post.
	 */
	async postDrama(game: Game, userId: number, drama: DramaItem): Promise<void> {
		const people = await db.select().from(characters).where(inArray(characters.id, [drama.characterId, drama.otherId]));
		const poster = people.find((c) => c.id === drama.characterId);
		const other = people.find((c) => c.id === drama.otherId);
		if (!poster || !other) return;
		const [post] = await db
			.insert(socialPosts)
			.values({
				gameId: game.id,
				characterId: poster.id,
				locationId: drama.locationId,
				content: drama.text,
				day: drama.day,
				hour: drama.hour,
				minute: drama.minute,
				likesTarget: Math.floor(Math.random() * (NPC_POST_LIKES + 1)),
				pending: true
			})
			.returning();
		await db.update(characterDrama).set({ postId: post.id }).where(eq(characterDrama.id, drama.id));
		this.writePostLater(game, userId, poster, post, '', this.dramaKind(drama), other.name);
		if (Math.random() < DRAMA_ANSWER_CHANCE) {
			const answered = later(post);
			await this.commentLater(userId, poster.name, other, post.id, answered);
			if (Math.random() < DRAMA_ANSWER_BACK_CHANCE) await this.commentLater(userId, poster.name, poster, post.id, later(answered));
		}
		await this.mutualsReact(game, userId, poster, post, other.id);
	}

	/**
	 * Somebody you hacked may post about it (hackService): that it happened,
	 * that it was you, or that their secret is out. Some hours after `from`, at
	 * a time people post, and their friends and rivals weigh in.
	 */
	async postHack(game: Game, userId: number, characterId: number, news: HackNews, from: At): Promise<void> {
		if (Math.random() >= HACK_POST_CHANCE[news]) return;
		const [poster] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
		if (!poster) return;
		let at = later(from);
		if (at.hour < POSTING_HOURS.from) at = { ...at, hour: POSTING_HOURS.from };
		else if (at.hour >= POSTING_HOURS.to) at = { ...at, day: at.day + 1, hour: POSTING_HOURS.from };
		const places = postingPlaces(at.hour);
		if (places.length === 0) return;
		const other = news === 'you' ? (await personaService.getActiveUserInfo(userId)).name : '';
		const [post] = await db
			.insert(socialPosts)
			.values({
				gameId: game.id,
				characterId,
				locationId: pick(places).id,
				content: '',
				...at,
				likesTarget: Math.floor(Math.random() * (NPC_POST_LIKES + 1)),
				pending: true
			})
			.returning();
		const kind: PostKind = { id: 'hack', weight: 0, photo: false, here: true, line: HACK_POST_LINES[news].replace(/\{\{char\}\}/g, () => poster.name) };
		this.writePostLater(game, userId, poster, post, '', kind, other);
		await this.mutualsReact(game, userId, poster, post);
	}

	/** Line up a comment stamped `at`: a templated line now, hidden until the Content LLM has written the real one. */
	private async commentLater(userId: number, posterName: string, character: Character, postId: number, at: At): Promise<void> {
		const [comment] = await db
			.insert(socialComments)
			.values({ postId, characterId: character.id, content: pick(TEMPLATE_COMMENTS), ...at, pending: true })
			.returning();
		this.writeCommentLater(userId, posterName, character, postId, comment.id);
	}

	/**
	 * The poster's friends on Lens (`areMutuals`: other characters, seeded per
	 * life) see the post: each may like it and a few comment, stamped over the
	 * hours after it (`later`), so they turn up as the day goes on. Friends
	 * (tieService) always see it; a rival never likes it but may leave a dig.
	 * `except` is someone who has already had their say.
	 */
	private async mutualsReact(game: Game, userId: number, poster: Poster, post: SocialPost, except?: number): Promise<void> {
		const library = await db
			.select({ id: characters.id })
			.from(characters)
			.where(eq(characters.userId, userId));
		const ties = new Map((await tieService.of(game.id, poster.id)).map((t) => [t.characterId, t.level.id]));
		const commenters: number[] = [];
		for (const { id } of library) {
			if (id === except) continue;
			const tie = ties.get(id) ?? 'none';
			if (isHostile(tie)) {
				if (Math.random() < RIVAL_COMMENT_CHANCE) commenters.push(id);
				continue;
			}
			if (!(isFriendly(tie) || areMutuals(game.id, poster.id, id)) || Math.random() >= NPC_FRIEND_LIKE_CHANCE) continue;
			await db.insert(socialLikes).values({ postId: post.id, characterId: id, ...later(post) }).onConflictDoNothing();
			if (Math.random() < NPC_FRIEND_COMMENT_CHANCE) commenters.push(id);
		}
		if (commenters.length === 0) return;
		const people = await db.select().from(characters).where(inArray(characters.id, commenters));
		const times = laterEach(people.length, post);
		for (const [i, person] of people.entries()) await this.commentLater(userId, poster.name, person, post.id, times[i]);
	}

	private async writePost(
		game: Game,
		userId: number,
		character: Poster,
		post: SocialPost,
		tag: string,
		kind: PostKind,
		other: string
	): Promise<void> {
		const place = getLocation(post.locationId);
		// Their last few posts, so they don't say the same thing again
		const recent = await db
			.select({ content: socialPosts.content })
			.from(socialPosts)
			.where(
				and(eq(socialPosts.gameId, game.id), eq(socialPosts.characterId, character.id), ne(socialPosts.id, post.id), eq(socialPosts.pending, false))
			)
			.orderBy(desc(socialPosts.id))
			.limit(RECENT_POSTS_SHOWN);
		// What's going on in the city today, for posts that react to it
		const events = eventsOn(post.day, post.hour).map((e) => `${e.name} at ${getLocation(e.locationId).name}`);
		const cityToday = [
			`Today's headline: ${headlineText(game.id, post.day, game.cityName)}`,
			weatherLine(game.id, post.day),
			events.length > 0 ? `On right now: ${events.join(', ')}.` : '',
			seasonLine(post.day),
			holidayLine(post.day)
		]
			.filter(Boolean)
			.join(' ');
		const when = `${weekdayLabel(post.day)} ${phaseAt(post.hour).label.toLowerCase()}, ${timeLabel(post.hour, post.minute)}`;
		const model = post.photo ? await this.photoModel(userId, character.id) : null;
		const prompt = fillPrompt(await readPrompt('content_social_post'), {
			char: character.name,
			app: SOCIAL_APP_NAME,
			city: game.cityName,
			description: descriptionOf(character),
			when,
			place: place.name,
			place_description: place.description,
			place_now: placeAt(place, post.hour),
			photo: post.photo && !model ? 'yes' : '',
			portrait: model ? 'yes' : '',
			text_only: post.photo ? '' : 'yes',
			tag,
			length: pick(POST_LENGTHS),
			kind: postKindLine(kind).replace(/\{\{other\}\}/g, other),
			here: kind.here ? 'yes' : '',
			wild: kind.wild ? 'yes' : '',
			other,
			city_today: cityToday,
			recent: recent.map((r) => `- ${r.content}`).join('\n')
		});
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'content-social_post',
			logCharacterName: character.name
		});
		const text = result.content.trim().replace(/^["']|["']$/g, '');
		if (!text) throw new Error('empty post');
		const image = model ? await this.takePhoto(userId, model, post, text, when) : null;
		await db.update(socialPosts).set({ content: text, image, pending: false }).where(eq(socialPosts.id, post.id));
	}

	/** Who a photo post shows: its character, with Lens Photos on and Image Tags to make them from. Null = the place. */
	private async photoModel(userId: number, characterId: number): Promise<Character | null> {
		const [settings] = await db.select({ lensImages: users.lensImages }).from(users).where(eq(users.id, userId)).limit(1);
		if (!settings?.lensImages) return null;
		const [character] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
		return character?.imageTags?.trim() ? character : null;
	}

	/**
	 * The photo of a character that goes with their post: the Image LLM picks
	 * the tags from the caption and the place, Stable Diffusion does the rest.
	 * Null when either can't, and the post shows the place's art as before.
	 */
	private async takePhoto(userId: number, character: Character, post: SocialPost, caption: string, when: string): Promise<string | null> {
		try {
			const place = getLocation(post.locationId);
			const baseTags = character.imageTags?.trim() ?? '';
			const tags = await imageTagGenerationService.generateLensPhotoTags({
				userId,
				characterName: character.name,
				baseTags,
				contextualTags: character.contextualTags?.trim() ?? '',
				app: SOCIAL_APP_NAME,
				post: caption,
				when,
				place: place.name,
				place_description: place.description,
				place_now: placeAt(place, post.hour)
			});
			if (!tags) throw new Error('The Image LLM chose no tags for it');
			const sd = await sdSettingsService.getUserSettings(userId);
			const result = await sdService.generateImage({
				characterTags: baseTags,
				contextTags: tags,
				settings: sd,
				mainPromptOverride: character.mainPromptOverride || undefined,
				negativePrompt: character.negativePromptOverride?.trim() || sd.negativePrompt
			});
			if (!result.success || !result.imageBuffer) throw new Error(result.error || 'Stable Diffusion returned no image');
			await fs.mkdir(IMAGES_DIR, { recursive: true });
			const filename = `lens_${post.id}_${Date.now()}.png`;
			await fs.writeFile(path.join(IMAGES_DIR, filename), result.imageBuffer);
			return `/api/images/${filename}`;
		} catch (error) {
			console.error(`📸 ${character.name}'s photo couldn't be made:`, error instanceof Error ? error.message : error);
			return null;
		}
	}

	/**
	 * Settle what fell due since the feed last ran: posts by everyone in
	 * the library in each hour passed (inside POSTING_HOURS, together
	 * CHARACTER_POSTS_PER_DAY a day), then influencer income for every
	 * week finished. The first run only starts the clock.
	 */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		const now = absMinutes(game.day, game.hour, game.minute);
		const set: Partial<Game> = {};
		if (game.feedCheckedTo === 0) {
			set.feedCheckedTo = now;
		} else if (now > game.feedCheckedTo) {
			// Everyone in the library posts, so their profiles fill up whether you follow them or not
			const people = await db
				.select({ id: characters.id, name: characters.name, description: characters.description, cardData: characters.cardData })
				.from(characters)
				.where(eq(characters.userId, userId));
			const postingHours = POSTING_HOURS.to - POSTING_HOURS.from;
			// The day's posts are shared out over everyone, so a bigger library doesn't post more
			const chance = CHARACTER_POSTS_PER_DAY / (postingHours * people.length);
			// Each whole hour that started after the last run, up to now
			for (let hourStart = Math.floor(game.feedCheckedTo / MINUTES_PER_HOUR + 1) * MINUTES_PER_HOUR; hourStart <= now; hourStart += MINUTES_PER_HOUR) {
				const hour = Math.floor((hourStart % MINUTES_PER_DAY) / MINUTES_PER_HOUR);
				if (hour < POSTING_HOURS.from || hour >= POSTING_HOURS.to) continue;
				const day = Math.floor(hourStart / MINUTES_PER_DAY) + 1;
				for (const person of people) {
					if (Math.random() >= chance) continue;
					const minute = Math.min(Math.floor(Math.random() * MINUTES_PER_HOUR), now - hourStart);
					await this.postFor(game, userId, person, { day, hour, minute });
				}
			}
			set.feedCheckedTo = now;
			await this.mutualMessages(game, userId, (now - game.feedCheckedTo) / MINUTES_PER_DAY);
		}

		await this.retryPending(game, userId);

		// Your posts' likes and followers come in over the hours after them
		const followers = await this.grow(game, now);
		if (followers !== game.followers) set.followers = followers;

		// Influencer income for each week finished (paid on the followers you have now)
		const week = Math.floor((game.day - 1) / DAYS_PER_WEEK) + 1;
		if (game.influencerPaidWeek < week - 1) {
			let money = game.money;
			for (let w = game.influencerPaidWeek + 1; w <= week - 1; w++) {
				const tier = influencerTier(followers);
				if (!tier) continue;
				money = round2(money + tier.weekly);
				await lifeService.log(
					game,
					'social',
					`${SOCIAL_APP_NAME} paid you ${formatMoney(tier.weekly)} for week ${w}: sponsored posts as a ${tier.label.toLowerCase()} (${followers.toLocaleString()} followers).`,
					'good',
					{ day: w * DAYS_PER_WEEK + 1, hour: 0, minute: 0 }
				);
			}
			set.money = money;
			set.influencerPaidWeek = week - 1;
		}
		if (Object.keys(set).length > 0) return set;
	}

	/**
	 * Bring each post that's still growing (anyone's likes, your followers) up
	 * to where `growthShare` says it should be by now. Returns your follower count after it, and logs
	 * crossing into an influencer tier.
	 */
	private async grow(game: Game, now: number): Promise<number> {
		const growing = await db
			.select()
			.from(socialPosts)
			.where(
				and(
					eq(socialPosts.gameId, game.id),
					or(gt(socialPosts.likesTarget, socialPosts.likes), gt(socialPosts.followersTarget, socialPosts.followersGained))
				)
			);
		let followers = game.followers;
		for (const post of growing) {
			const share = growthShare(now - absMinutes(post.day, post.hour, post.minute));
			const likes = Math.max(post.likes, Math.round(post.likesTarget * share));
			const gained = Math.max(post.followersGained, Math.round(post.followersTarget * share));
			if (likes === post.likes && gained === post.followersGained) continue;
			await db.update(socialPosts).set({ likes, followersGained: gained }).where(eq(socialPosts.id, post.id));
			if (post.characterId === null) followers += gained - post.followersGained;
		}
		const before = influencerTier(game.followers);
		const after = influencerTier(followers);
		if (after && after !== before) {
			await lifeService.log(
				game,
				'social',
				`${followers.toLocaleString()} followers on ${SOCIAL_APP_NAME}: you're a ${after.label.toLowerCase()} now. Sponsors pay ${formatMoney(after.weekly)} a week.`,
				'good'
			);
		}
		return followers;
	}

	/** The chance a follow of yours is returned, from your tier and charisma. */
	private followBack(game: Game): number {
		const tierIndex = INFLUENCER_TIERS.findIndex((t) => t === influencerTier(game.followers)) + 1;
		return followBackChance(tierIndex, skillLevel(game.skills, 'charisma'));
	}

	/**
	 * Post a caption of your own from where you are, with a photo of the place
	 * if you like. Takes no time. A photo and a trending tag add reach. What it
	 * will reach is decided now, but the likes and followers come in over the
	 * hours after (`grow`, in the catch-up), and so do the people who know you
	 * (contacts, and anyone following you) and a few strangers liking and commenting.
	 */
	async post(gameId: number, userId: number, caption: unknown, withPhoto: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const content = typeof caption === 'string' ? caption.trim() : '';
		if (!content) throw new GameActionError('Write a caption', 400);
		if (content.length > CAPTION_MAX) throw new GameActionError(`Keep it under ${CAPTION_MAX} characters`, 400);
		const photo = withPhoto === true;
		if (photo && postPhoto(game.locationId, game.hour) === null) throw new GameActionError("There's nothing to take a photo of here", 400);

		const today = await db
			.select({ id: socialPosts.id })
			.from(socialPosts)
			.where(and(eq(socialPosts.gameId, gameId), isNull(socialPosts.characterId), eq(socialPosts.day, game.day)));
		const trend = trendIn(content, trendingTags(game.id, game.day, game.cityName));
		const gained = followersFor(game, today.length, Math.random(), { photo, trending: !!trend });
		const likes = Math.round(gained * 1.5 + game.followers * POST_LIKE_SHARE * Math.random());
		const [post] = await db
			.insert(socialPosts)
			.values({
				gameId,
				characterId: null,
				locationId: game.locationId,
				content,
				...nowOf(game),
				likesTarget: likes,
				followersTarget: gained,
				photo
			})
			.returning();
		await this.react(game, userId, post, today.length);
		return { trend: trend?.tag ?? null };
	}

	/**
	 * The people who know you see your post: each contact (more likely the
	 * closer you are) and each account following you back may like it, a few
	 * comment (a templated line now, the Content LLM's in the background), and
	 * anyone you follow who doesn't follow you back gets another look. A few
	 * strangers come across it too, like it, and may comment or follow you. Each is
	 * stamped when they get round to it (`later`), so they turn up over time.
	 */
	private async react(game: Game, userId: number, post: SocialPost, postsToday: number): Promise<void> {
		const now = absMinutes(game.day, game.hour, game.minute);
		const audience = new Map((await this.contactRows(game.id)).map((c) => [c.characterId, c.relationship]));
		const inPhone = new Set(audience.keys());
		const follows = await this.followRows(game.id);
		for (const f of follows) if (followsYouBy(f, now) && !audience.has(f.characterId)) audience.set(f.characterId, 0);
		// Someone right here with you sees it in person, not on the app
		if (game.encounterCharacterId !== null) audience.delete(game.encounterCharacterId);

		const commenters: number[] = [];
		const fromFollower = followerCommentChance([...audience.keys()].filter((id) => !inPhone.has(id)).length);
		const angry = await knowsYouHacked(game.id);
		for (const [characterId, relationship] of audience) {
			// Someone who knows you hacked them won't like it, but may have something to say
			if (angry.has(characterId)) {
				if (Math.random() < RIVAL_COMMENT_CHANCE) commenters.push(characterId);
				continue;
			}
			if (Math.random() >= friendLikeChance(relationship)) continue;
			await db.insert(socialLikes).values({ postId: post.id, characterId, ...later(nowOf(game)) }).onConflictDoNothing();
			if (Math.random() < (inPhone.has(characterId) ? FRIEND_COMMENT_CHANCE : fromFollower)) commenters.push(characterId);
		}

		const followChance = this.followBack(game);
		// They're among the followers the post brings, so never more of them than that
		let followersLeft = post.followersTarget;
		const reach = strangersFor(post.followersTarget, postsToday, Math.random());
		const strangers = await this.strangersWhoSee(game, userId, reach);
		for (const characterId of strangers) {
			const at = later(nowOf(game));
			await db.insert(socialLikes).values({ postId: post.id, characterId, ...at }).onConflictDoNothing();
			if (Math.random() < STRANGER_COMMENT_CHANCE) commenters.push(characterId);
			if (followersLeft <= 0 || Math.random() >= followChance) continue;
			followersLeft--;
			await db.insert(socialFollows).values({
				gameId: game.id,
				characterId,
				youFollow: false,
				followsYou: true,
				followedDay: at.day,
				followedHour: at.hour,
				followedMinute: at.minute
			});
		}
		// Out of strangers: the rest of its reach is people who follow you already, as taken with it as a stranger
		const followers = [...audience.keys()].filter((id) => !inPhone.has(id) && !angry.has(id)).sort(() => Math.random() - 0.5);
		for (const characterId of followers.slice(0, reach - strangers.length)) {
			await db.insert(socialLikes).values({ postId: post.id, characterId, ...later(nowOf(game)) }).onConflictDoNothing();
			if (Math.random() < STRANGER_COMMENT_CHANCE && !commenters.includes(characterId)) commenters.push(characterId);
		}
		if (commenters.length > 0) {
			const people = await db.select().from(characters).where(inArray(characters.id, commenters));
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			const times = laterEach(people.length, nowOf(game));
			for (const [i, person] of people.entries()) await this.commentLater(userId, userName, person, post.id, times[i]);
		}

		const chance = followChance * FOLLOW_BACK_ON_POST;
		for (const f of follows) {
			if (!f.youFollow || f.followsYou || Math.random() >= chance) continue;
			const at = later(nowOf(game));
			await db
				.update(socialFollows)
				.set({ followsYou: true, followedDay: at.day, followedHour: at.hour, followedMinute: at.minute })
				.where(eq(socialFollows.id, f.id));
		}
	}

	/** People from the library with no tie to you on Lens or in your phone who come across a post of yours. */
	private async strangersWhoSee(game: Game, userId: number, reach: number): Promise<number[]> {
		const known = new Set([
			...(await this.contactRows(game.id)).map((c) => c.characterId),
			...(await this.followRows(game.id)).map((f) => f.characterId),
			...(await db.select({ id: blockedContacts.characterId }).from(blockedContacts).where(eq(blockedContacts.gameId, game.id))).map((b) => b.id)
		]);
		if (game.encounterCharacterId !== null) known.add(game.encounterCharacterId);
		const strangers = (await db.select({ id: characters.id }).from(characters).where(eq(characters.userId, userId)))
			.map((c) => ({ id: c.id, order: Math.random() }))
			.filter((c) => !known.has(c.id))
			.sort((a, b) => a.order - b.order);
		return strangers.slice(0, reach).map((c) => c.id);
	}

	/** Write someone's comment on a post in their voice (`content_social_comment.txt`). */
	private async writeComment(userId: number, userName: string, character: Character, postId: number, commentId: number): Promise<void> {
		// Read now, not when the comment was lined up: the post has been written since
		const [post] = await db.select().from(socialPosts).where(eq(socialPosts.id, postId)).limit(1);
		// Dropped (its comments went with it), or still to be written (`retryPending` comes back to it)
		if (!post || post.pending) return;
		const [own] = await db.select().from(socialComments).where(eq(socialComments.id, commentId)).limit(1);
		if (!own) return;
		// Only what was there by the time they comment
		const others = (await db
			.select({ content: socialComments.content, name: characters.name, day: socialComments.day, hour: socialComments.hour, minute: socialComments.minute })
			.from(socialComments)
			.leftJoin(characters, eq(characters.id, socialComments.characterId))
			.where(and(eq(socialComments.postId, postId), eq(socialComments.pending, false)))
			.orderBy(socialComments.id))
			.filter((c) => byTime(c, own) <= 0)
			.sort(byTime);
		// Their last few comments elsewhere, so they don't lean on the same line
		const recent = await db
			.select({ content: socialComments.content })
			.from(socialComments)
			.innerJoin(socialPosts, eq(socialComments.postId, socialPosts.id))
			.where(
				and(
					eq(socialPosts.gameId, post.gameId),
					ne(socialPosts.id, postId),
					eq(socialComments.characterId, character.id),
					eq(socialComments.pending, false)
				)
			)
			.orderBy(desc(socialComments.id))
			.limit(RECENT_POSTS_SHOWN);
		const prompt = fillPrompt(await readPrompt('content_social_comment'), {
			char: character.name,
			user: userName,
			app: SOCIAL_APP_NAME,
			post: post.content,
			place: getLocation(post.locationId).name,
			photo: post.photo && !post.image ? 'yes' : '',
			portrait: post.image ? 'yes' : '',
			description: descriptionOf(character),
			stance: await this.stance(post, userName, character),
			shape: pick(COMMENT_SHAPES),
			others: others.map((c) => `- ${c.name ?? 'Someone'}: ${c.content}`).join('\n'),
			recent: recent.map((c) => `- ${c.content}`).join('\n')
		});
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'content-social_comment',
			logCharacterName: character.name
		});
		const text = result.content.trim().replace(/^["']|["']$/g, '');
		if (!text) throw new Error('empty comment');
		await db.update(socialComments).set({ content: text, pending: false }).where(eq(socialComments.id, commentId));
	}

	/**
	 * Where a commenter stands on a character's post, for the writer: it's about
	 * them, it's their own and they're answering, or they're a friend or rival of
	 * whoever posted it. On your posts, that they don't know you when they don't.
	 * Empty when there's nothing to say.
	 */
	private async stance(post: SocialPost, posterName: string, character: Character): Promise<string> {
		const char = character.name;
		if (post.characterId === null) {
			if ((await knowsYouHacked(post.gameId)).has(character.id)) return hackGrudgeLine(char, posterName);
			if ((await this.contactRows(post.gameId)).some((c) => c.characterId === character.id)) return '';
			return `${char} doesn't know ${posterName} personally: the post came up in ${char}'s feed. ${char} writes the way they would to a stranger online.`;
		}
		const drama = (await tieService.byPost([post.id])).get(post.id);
		if (drama?.otherId === character.id) {
			const how =
				drama.tone === 'beef'
					? `${char} claps back in front of everyone: petty, not hateful.`
					: `${char} answers in front of everyone, the way they would with someone they've just had a good moment with.`;
			return `The post is about ${char}. What happened: ${drama.text} ${how}`;
		}
		if (post.characterId === character.id) {
			return `This is ${char}'s own post, and ${char} is back in the comments answering ${drama?.otherName ?? 'the last one there'}.${drama ? ` What happened: ${drama.text}` : ''}`;
		}
		const tie = (await tieService.of(post.gameId, character.id)).find((t) => t.characterId === post.characterId);
		const lines: string[] = [];
		if (tie && isHostile(tie.level.id)) lines.push(`${char} and ${posterName} can't stand each other, and ${char} can't resist a dig: petty, not hateful.`);
		else if (tie) lines.push(`${char} and ${posterName} are ${tie.level.label.toLowerCase()}.`);
		if (drama) lines.push(`What the post is about: ${drama.text}`);
		if (drama?.tone === 'beef' && tie && isFriendly(tie.level.id)) lines.push(`${char} is on ${posterName}'s side against ${drama.otherName}.`);
		return lines.join(' ');
	}

	/** A post in this life, or a 404. */
	private async getPost(gameId: number, postId: unknown): Promise<SocialPost> {
		const id = Number(postId);
		const [post] = Number.isInteger(id)
			? await db.select().from(socialPosts).where(and(eq(socialPosts.id, id), eq(socialPosts.gameId, gameId))).limit(1)
			: [];
		if (!post) throw new GameActionError('No such post', 404);
		return post;
	}

	/** Like or unlike a post. Takes no time. */
	async like(gameId: number, userId: number, postId: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const post = await this.getPost(gameId, postId);
		if (post.characterId === null) throw new GameActionError("You can't like your own post", 400);
		const liked = !post.liked;
		await db.update(socialPosts).set({ liked }).where(eq(socialPosts.id, post.id));
		return { liked };
	}

	/**
	 * Comment on a post. Takes no time. On someone's post they may reply under
	 * it (COMMENT_REPLY_CHANCE; written in the background, `writeReply`), and for a contact it counts a little toward
	 * how close you are. On your own post it's a reply to the comments there.
	 */
	async comment(gameId: number, userId: number, postId: unknown, text: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const post = await this.getPost(gameId, postId);
		const content = typeof text === 'string' ? text.trim() : '';
		if (!content) throw new GameActionError('Write a comment', 400);
		if (content.length > CAPTION_MAX) throw new GameActionError(`Keep it under ${CAPTION_MAX} characters`, 400);
		const at = nowOf(game);
		await db.insert(socialComments).values({ postId: post.id, characterId: null, content, ...at });
		if (post.characterId === null) return {};

		await peopleService.addPoints(gameId, post.characterId, COMMENT_RELATIONSHIP_POINTS);
		if (Math.random() >= COMMENT_REPLY_CHANCE) return {};
		const [character] = await db.select().from(characters).where(eq(characters.id, post.characterId)).limit(1);
		if (!character) return {};
		// Your comment is up at once; the reply comes some time after it
		const [reply] = await db
			.insert(socialComments)
			.values({ postId: post.id, characterId: character.id, content: pick(TEMPLATE_REPLIES), ...later(at, REPLY_HALF_LIFE), pending: true })
			.returning();
		this.writeInTurn(
			`replies:${post.id}`,
			`comment:${reply.id}`,
			'reply',
			() => this.writeReply(userId, character, post, content, reply.id),
			() => db.delete(socialComments).where(eq(socialComments.id, reply.id))
		);
		return {};
	}

	/** Write the poster's reply to your comment (`content_social_reply.txt`). */
	private async writeReply(userId: number, character: Character, post: SocialPost, comment: string, replyId: number): Promise<void> {
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const prompt = fillPrompt(await readPrompt('content_social_reply'), {
			char: character.name,
			user: userName,
			app: SOCIAL_APP_NAME,
			post: post.content,
			comment,
			description: descriptionOf(character),
			stance: (await knowsYouHacked(post.gameId)).has(character.id) ? hackGrudgeLine(character.name, userName) : ''
		});
		const settings = await contentLlmSettingsService.getUserSettings(userId);
		const result = await callLlm({
			messages: [{ role: 'user', content: prompt }],
			settings,
			logType: 'content-social_reply',
			logCharacterName: character.name
		});
		const text = result.content.trim().replace(/^["']|["']$/g, '');
		if (!text) throw new Error('empty reply');
		await db.update(socialComments).set({ content: text, pending: false }).where(eq(socialComments.id, replyId));
	}

	/** A library character of yours who isn't in your phone, or an error. */
	private async stranger(game: Game, userId: number, characterId: unknown): Promise<Character> {
		const id = Number(characterId);
		const [character] = Number.isInteger(id)
			? await db.select().from(characters).where(and(eq(characters.id, id), eq(characters.userId, userId))).limit(1)
			: [];
		if (!character) throw new GameActionError('No such account', 404);
		if (await contactService.get(game.id, character.id)) throw new GameActionError(`${character.name} is in your phone already`, 409);
		return character;
	}

	/**
	 * Follow or unfollow someone who isn't in your phone. Takes no time. A new
	 * follow may be returned (`followBackChance`), some time later (`later`);
	 * unfollowing doesn't make them unfollow you.
	 */
	async follow(gameId: number, userId: number, characterId: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const character = await this.stranger(game, userId, characterId);
		const [row] = await db
			.select()
			.from(socialFollows)
			.where(and(eq(socialFollows.gameId, gameId), eq(socialFollows.characterId, character.id)))
			.limit(1);
		if (row?.youFollow) {
			await db.update(socialFollows).set({ youFollow: false }).where(eq(socialFollows.id, row.id));
			return { following: false, name: character.name };
		}
		const followsBack = !row?.followsYou && Math.random() < this.followBack(game);
		const when = later(nowOf(game));
		const back = followsBack ? { followsYou: true, followedDay: when.day, followedHour: when.hour, followedMinute: when.minute } : {};
		if (row) {
			await db.update(socialFollows).set({ youFollow: true, ...back }).where(eq(socialFollows.id, row.id));
		} else {
			await db.insert(socialFollows).values({ gameId, characterId: character.id, youFollow: true, ...back });
		}
		return { following: true, name: character.name };
	}

	/**
	 * Message someone you follow who follows you back: they go in your phone
	 * (met on Lens, `LENS_LOCATION_ID`) with a notice in the new thread, and
	 * the texting carries on there. Takes no time.
	 */
	async message(gameId: number, userId: number, characterId: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const character = await this.stranger(game, userId, characterId);
		const [row] = await db
			.select()
			.from(socialFollows)
			.where(and(eq(socialFollows.gameId, gameId), eq(socialFollows.characterId, character.id)))
			.limit(1);
		if (!row || !followsYouBy(row, absMinutes(game.day, game.hour, game.minute))) throw new GameActionError(`${character.name} doesn't follow you, so they won't see a message`, 409);
		if (await contactService.isBlocked(game.id, character.id)) throw new GameActionError(`You've blocked ${character.name}`, 409);
		await contactService.addMatch(game, character.id, LENS_LOCATION_ID);
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		await textService.notice(userId, character.id, `[${userName} and ${character.name} follow each other on ${SOCIAL_APP_NAME} and started talking there]`);
		await lifeService.log(game, 'social', `You and ${character.name} got talking on ${SOCIAL_APP_NAME}. They're in your phone now.`, 'good');
		return { characterId: character.id, name: character.name };
	}

	/**
	 * Over the `days` since the last look, someone you follow who follows you
	 * back may message you first (MUTUAL_MESSAGE_CHANCE_PER_DAY each, one of them
	 * at a time). Not while you're talking to someone.
	 */
	private async mutualMessages(game: Game, userId: number, days: number): Promise<void> {
		if (game.encounterConversationId !== null) return;
		const now = absMinutes(game.day, game.hour, game.minute);
		const chance = 1 - Math.pow(1 - MUTUAL_MESSAGE_CHANCE_PER_DAY, days);
		const keen = (await this.followRows(game.id)).filter(
			(f) => f.youFollow && followsYouBy(f, now) && f.characterId !== game.encounterCharacterId && Math.random() < chance
		);
		const free: number[] = [];
		for (const { characterId } of keen) {
			if (!(await contactService.get(game.id, characterId)) && !(await contactService.isBlocked(game.id, characterId))) free.push(characterId);
		}
		if (free.length === 0) return;
		const characterId = free[Math.floor(Math.random() * free.length)];
		// In the background: it arrives when it's written
		this.messageYou(game, userId, characterId).catch((error) => console.error(`Failed to have someone message you on ${SOCIAL_APP_NAME}:`, error));
	}

	/**
	 * They message you first (`text_lens_first.txt`): in your phone from then
	 * on, as when you message them (`message`). If it can't be written it never
	 * happened.
	 */
	private async messageYou(game: Game, userId: number, characterId: number): Promise<void> {
		const [character] = await db.select().from(characters).where(eq(characters.id, characterId)).limit(1);
		if (!character) return;
		await contactService.addMatch(game, characterId, LENS_LOCATION_ID);
		const userName = (await personaService.getActiveUserInfo(userId)).name;
		const thread = await textService.notice(userId, characterId, `[${character.name} and ${userName} follow each other on ${SOCIAL_APP_NAME}, and ${character.name} messaged first]`);
		const notice = thread?.at(-1);
		let sent = false;
		try {
			sent = await textService.textAbout(game, userId, characterId, 'text_lens_first', {});
		} finally {
			// Unless you've texted them in the meantime
			const wrote = notice && (await textService.getMessages(notice.conversationId)).some((m) => m.id > notice.id);
			if (!sent && !wrote) {
				await db.delete(contacts).where(and(eq(contacts.gameId, game.id), eq(contacts.characterId, characterId)));
				if (notice) await db.delete(messages).where(eq(messages.id, notice.id));
			}
		}
		if (sent) await lifeService.log(game, 'social', `${character.name} messaged you on ${SOCIAL_APP_NAME}. They're in your phone now.`, 'good');
	}

	/** Write your bio. Takes no time. */
	async setBio(gameId: number, userId: number, text: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const bio = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
		if (bio.length > BIO_MAX) throw new GameActionError(`Keep it under ${BIO_MAX} characters`, 400);
		await db.update(games).set({ lensBio: bio }).where(eq(games.id, gameId));
		return { bio };
	}

	/** Delete a post of yours (the followers it brought stay). Takes no time. */
	async remove(gameId: number, userId: number, postId: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const post = await this.getPost(gameId, postId);
		if (post.characterId !== null) throw new GameActionError("That's not your post", 403);
		await db.delete(socialPosts).where(and(eq(socialPosts.id, post.id), isNull(socialPosts.characterId)));
		return { removed: true };
	}
}

export const socialService = new SocialService();

registerCatchUp('social', (game, userId) => socialService.catchUp(game, userId));
