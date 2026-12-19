import { db } from '../db';
import { characters, contacts, games, socialComments, socialPosts } from '../db/schema';
import type { Character, Game, SocialPost } from '../db/schema';
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { gameService } from './gameService';
import { GameActionError } from './gameActionError';
import { lifeService, registerCatchUp } from './lifeService';
import { personaService } from './personaService';
import { peopleService } from './peopleService';
import { contentLlmSettingsService } from './contentLlmSettingsService';
import { callLlm } from './llmCallService';
import { processConditionals } from '../llm';
import { readPrompt } from '../prompts';
import { absMinutes } from '$lib/game/jobs';
import { DAYS_PER_WEEK, MINUTES_PER_DAY, MINUTES_PER_HOUR, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
import { getLocation, placeAt } from '$lib/game/city';
import { formatMoney } from '$lib/game/money';
import {
	CAPTION_MAX,
	COMMENT_RELATIONSHIP_POINTS,
	COMMENT_REPLY_CHANCE,
	NPC_POST_LIKES,
	POST_LIKE_SHARE,
	POSTING_HOURS,
	POSTS_PER_CONTACT_PER_DAY,
	SOCIAL_APP_NAME,
	TEMPLATE_POSTS,
	TEMPLATE_REPLIES,
	followersFor,
	influencerTier,
	postingPlaces
} from '$lib/game/apps';

/** A comment as the feed shows it. */
export interface FeedComment {
	id: number;
	/** Null = you. */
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
	content: string;
	day: number;
	hour: number;
	minute: number;
	likes: number;
	liked: boolean;
	followersGained: number;
	comments: FeedComment[];
}

type Poster = Pick<Character, 'id' | 'name' | 'description' | 'cardData'>;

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

/**
 * Lens, the social feed: your contacts post about their day (the `social`
 * catch-up, a few posts per day across them, written by the Content LLM in
 * the background over a templated line, so the feed works offline), you like
 * and comment, and you post too, gaining followers from what shows about your
 * life (`postReach`). Enough followers pay a weekly influencer income.
 * Nothing here takes time.
 */
class SocialService {
	private loggedLlmFailure = false;

	/** Log the first Content LLM failure of a run; later ones stay quiet. */
	private llmFailed(what: string, error: unknown): void {
		if (this.loggedLlmFailure) return;
		this.loggedLlmFailure = true;
		console.error(`📸 Lens ${what}: the Content LLM failed, using templated lines:`, error instanceof Error ? error.message : error);
	}

	/** The feed, newest first, with comments oldest first. */
	async feed(gameId: number, userName: string): Promise<FeedPost[]> {
		const posts = await db
			.select({
				post: socialPosts,
				name: characters.name,
				image: characters.imageData,
				thumbnail: characters.thumbnailData
			})
			.from(socialPosts)
			.leftJoin(characters, eq(characters.id, socialPosts.characterId))
			.where(eq(socialPosts.gameId, gameId))
			.orderBy(desc(socialPosts.day), desc(socialPosts.hour), desc(socialPosts.minute), desc(socialPosts.id));
		const ids = posts.map((p) => p.post.id);
		const comments = ids.length
			? await db
					.select({ comment: socialComments, name: characters.name })
					.from(socialComments)
					.leftJoin(characters, eq(characters.id, socialComments.characterId))
					.where(inArray(socialComments.postId, ids))
					.orderBy(socialComments.id)
			: [];
		return posts.map(({ post, name, image, thumbnail }) => ({
			id: post.id,
			characterId: post.characterId,
			name: post.characterId === null ? userName : name,
			image: thumbnail || image,
			place: getLocation(post.locationId).name,
			content: post.content,
			day: post.day,
			hour: post.hour,
			minute: post.minute,
			likes: post.likes,
			liked: post.liked,
			followersGained: post.followersGained,
			comments: comments
				.filter((c) => c.comment.postId === post.id)
				.map(({ comment, name: who }) => ({
					id: comment.id,
					name: comment.characterId === null ? null : who,
					content: comment.content,
					day: comment.day,
					hour: comment.hour,
					minute: comment.minute
				}))
		}));
	}

	/** Your contacts' posts so far today, for the city page's Apps card. */
	async postsToday(gameId: number, day: number): Promise<number> {
		const rows = await db
			.select({ id: socialPosts.id })
			.from(socialPosts)
			.where(and(eq(socialPosts.gameId, gameId), eq(socialPosts.day, day), isNotNull(socialPosts.characterId)));
		return rows.length;
	}

	/**
	 * A contact's post at `at`: a templated line now, rewritten by the Content
	 * LLM in the background (`content_social_post.txt`) when it can.
	 */
	async postFor(game: Game, userId: number, character: Poster, at: { day: number; hour: number; minute: number }): Promise<void> {
		const places = postingPlaces(at.hour);
		if (places.length === 0) return;
		const place = pick(places);
		const content = pick(TEMPLATE_POSTS[phaseAt(at.hour).id]).replace('{place}', place.name);
		const [post] = await db
			.insert(socialPosts)
			.values({
				gameId: game.id,
				characterId: character.id,
				locationId: place.id,
				content,
				...at,
				likes: Math.floor(Math.random() * (NPC_POST_LIKES + 1))
			})
			.returning();
		this.writePost(game, userId, character, post).catch((error) => this.llmFailed('post', error));
	}

	private async writePost(game: Game, userId: number, character: Poster, post: SocialPost): Promise<void> {
		const place = getLocation(post.locationId);
		const card = cardOf(character);
		const prompt = fillPrompt(await readPrompt('content_social_post'), {
			char: character.name,
			app: SOCIAL_APP_NAME,
			city: game.cityName,
			description: descriptionOf(character),
			personality: typeof card.personality === 'string' ? card.personality : '',
			when: `${weekdayLabel(post.day)} ${phaseAt(post.hour).label.toLowerCase()}, ${timeLabel(post.hour, post.minute)}`,
			place: place.name,
			place_description: place.description,
			place_now: placeAt(place, post.hour)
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
		await db.update(socialPosts).set({ content: text }).where(eq(socialPosts.id, post.id));
	}

	/**
	 * Settle what fell due since the feed last ran: contacts' posts in each
	 * hour passed (inside POSTING_HOURS, each contact at
	 * POSTS_PER_CONTACT_PER_DAY a day), then influencer income for every
	 * week finished. The first run only starts the clock.
	 */
	async catchUp(game: Game, userId: number): Promise<Partial<Game> | void> {
		const now = absMinutes(game.day, game.hour, game.minute);
		const set: Partial<Game> = {};
		if (game.feedCheckedTo === 0) {
			set.feedCheckedTo = now;
		} else if (now > game.feedCheckedTo) {
			const people = await db
				.select({ id: characters.id, name: characters.name, description: characters.description, cardData: characters.cardData })
				.from(contacts)
				.innerJoin(characters, eq(characters.id, contacts.characterId))
				.where(eq(contacts.gameId, game.id));
			const postingHours = POSTING_HOURS.to - POSTING_HOURS.from;
			const chance = POSTS_PER_CONTACT_PER_DAY / postingHours;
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
		}

		// Influencer income for each week finished (paid on the followers you have now)
		const week = Math.floor((game.day - 1) / DAYS_PER_WEEK) + 1;
		if (game.influencerPaidWeek < week - 1) {
			let money = game.money;
			for (let w = game.influencerPaidWeek + 1; w <= week - 1; w++) {
				const tier = influencerTier(game.followers);
				if (!tier) continue;
				money = round2(money + tier.weekly);
				await lifeService.log(
					game,
					'social',
					`${SOCIAL_APP_NAME} paid you ${formatMoney(tier.weekly)} for week ${w}: sponsored posts as a ${tier.label.toLowerCase()} (${game.followers.toLocaleString()} followers).`,
					'good',
					{ day: w * DAYS_PER_WEEK + 1, hour: 0, minute: 0 }
				);
			}
			set.money = money;
			set.influencerPaidWeek = week - 1;
		}
		if (Object.keys(set).length > 0) return set;
	}

	/** Post a caption of your own from where you are. Takes no time. */
	async post(gameId: number, userId: number, caption: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const content = typeof caption === 'string' ? caption.trim() : '';
		if (!content) throw new GameActionError('Write a caption', 400);
		if (content.length > CAPTION_MAX) throw new GameActionError(`Keep it under ${CAPTION_MAX} characters`, 400);

		const today = await db
			.select({ id: socialPosts.id })
			.from(socialPosts)
			.where(and(eq(socialPosts.gameId, gameId), isNull(socialPosts.characterId), eq(socialPosts.day, game.day)));
		const gained = followersFor(game, today.length, Math.random());
		const likes = Math.round(gained * 1.5 + game.followers * POST_LIKE_SHARE * Math.random());
		await db.insert(socialPosts).values({
			gameId,
			characterId: null,
			locationId: game.locationId,
			content,
			day: game.day,
			hour: game.hour,
			minute: game.minute,
			likes,
			followersGained: gained
		});
		const followers = game.followers + gained;
		const [updated] = await db.update(games).set({ followers, updatedAt: new Date() }).where(eq(games.id, gameId)).returning();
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
		return { game: updated, gained, likes };
	}

	/** A contact's post in this life, or a 404. */
	private async contactPost(gameId: number, postId: unknown): Promise<SocialPost> {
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
		const post = await this.contactPost(gameId, postId);
		if (post.characterId === null) throw new GameActionError("You can't like your own post", 400);
		const liked = !post.liked;
		await db.update(socialPosts).set({ liked }).where(eq(socialPosts.id, post.id));
		return { liked };
	}

	/**
	 * Comment on a contact's post. Takes no time. They may reply under it
	 * (COMMENT_REPLY_CHANCE; Content LLM, `content_social_reply.txt`, a
	 * templated line without it), and it counts a little toward how close you
	 * are.
	 */
	async comment(gameId: number, userId: number, postId: unknown, text: unknown) {
		const game = await gameService.getGameById(gameId, userId);
		if (!game) return null;
		const post = await this.contactPost(gameId, postId);
		const content = typeof text === 'string' ? text.trim() : '';
		if (!content) throw new GameActionError('Write a comment', 400);
		if (content.length > CAPTION_MAX) throw new GameActionError(`Keep it under ${CAPTION_MAX} characters`, 400);
		const stamp = { day: game.day, hour: game.hour, minute: game.minute };
		await db.insert(socialComments).values({ postId: post.id, characterId: null, content, ...stamp });
		if (post.characterId === null) return { replied: false };

		await peopleService.addPoints(gameId, post.characterId, COMMENT_RELATIONSHIP_POINTS);
		if (Math.random() >= COMMENT_REPLY_CHANCE) return { replied: false };
		const [character] = await db.select().from(characters).where(eq(characters.id, post.characterId)).limit(1);
		if (!character) return { replied: false };
		let reply = pick(TEMPLATE_REPLIES);
		try {
			const userName = (await personaService.getActiveUserInfo(userId)).name;
			const prompt = fillPrompt(await readPrompt('content_social_reply'), {
				char: character.name,
				user: userName,
				app: SOCIAL_APP_NAME,
				post: post.content,
				comment: content,
				description: descriptionOf(character)
			});
			const settings = await contentLlmSettingsService.getUserSettings(userId);
			const result = await callLlm({
				messages: [{ role: 'user', content: prompt }],
				settings,
				logType: 'content-social_reply',
				logCharacterName: character.name
			});
			const written = result.content.trim().replace(/^["']|["']$/g, '');
			if (written) reply = written;
		} catch (error) {
			this.llmFailed('reply', error);
		}
		await db.insert(socialComments).values({ postId: post.id, characterId: character.id, content: reply, ...stamp });
		return { replied: true };
	}
}

export const socialService = new SocialService();

registerCatchUp('social', (game, userId) => socialService.catchUp(game, userId));
