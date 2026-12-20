<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { browser } from '$app/environment';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import Avatar from './lens/Avatar.svelte';
	import PostCard from './lens/PostCard.svelte';
	import Composer from './lens/Composer.svelte';
	import StoryViewer from './lens/StoryViewer.svelte';
	import ExploreTab from './lens/ExploreTab.svelte';
	import ActivityTab from './lens/ActivityTab.svelte';
	import ProfileView from './lens/ProfileView.svelte';
	import { formatMoney } from '$lib/game/money';
	import { SOCIAL_APP_NAME, influencerTier, nextInfluencerTier } from '$lib/game/apps';
	import { STORY_HOURS, stamp, tagsIn } from '$lib/game/lens';
	import { countLabel, setLens, type LensData, type LensTab, type StoryGroup } from './lens/shared';

	/**
	 * Lens, the social app, somewhere between a photo feed and a timeline:
	 * **Home** (stories from the last day, posting from where you are, the
	 * feed), **Explore** (search, trending tags, people to follow, photos),
	 * **Activity** (likes, comments, replies, follow-backs) and your
	 * **Profile**. Anyone's name opens their profile, a hashtag its posts, a
	 * grid tile its post. Nothing here takes time.
	 */
	let {
		data,
		embedded = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: LensData;
		/** Inside the phone: no page header, just the figure and the content. */
		embedded?: boolean;
	} = $props();

	const TABS = [
		{ id: 'home', label: 'Home' },
		{ id: 'explore', label: 'Explore' },
		{ id: 'activity', label: 'Activity' },
		{ id: 'profile', label: 'Profile' }
	] as const;

	/** Something opened over the tab: a profile (null = yours), a post, a hashtag. */
	type View = { kind: 'profile'; id: number | null } | { kind: 'post'; id: number } | { kind: 'tag'; tag: string };

	let game = $derived(data.game);
	let tier = $derived(influencerTier(game.followers));
	let next = $derived(nextInfluencerTier(game.followers));

	let tab = $state<LensTab>('home');
	let views = $state<View[]>([]);
	let view = $derived(views.at(-1) ?? null);
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<{ text: string; href?: string; link?: string } | null>(null);
	let top = $state<HTMLDivElement | null>(null);

	let accountsById = $derived(new Map(data.accounts.map((a) => [a.characterId, a])));

	// Activity since you last looked (remembered per life, in game minutes)
	let seenKey = $derived(`lensSeen:${game.id}`);
	let seenTo = $state(Number.MAX_SAFE_INTEGER);
	let unseen = $derived(data.notices.filter((n) => stamp(n.day, n.hour, n.minute) > seenTo).length);

	// Stories you've watched: the newest post seen per person ('me' for yours)
	let storiesKey = $derived(`lensStoriesSeen:${game.id}`);
	let storiesSeen = $state<Record<string, number>>({});
	let story = $state<number | null>(null);
	// The order stories play in, fixed when you open them (watching one would otherwise reorder them)
	let storyOrder = $state<(number | null)[]>([]);
	let storyPlaying = $derived(
		storyOrder.map((id) => storyGroups.find((g) => g.characterId === id)).filter((g): g is StoryGroup => g !== undefined)
	);
	// Where Activity's "new" ends: what you'd seen before opening it this time
	let activitySince = $state(0);

	onMount(() => {
		seenTo = Number(localStorage.getItem(seenKey) ?? 0);
		try {
			storiesSeen = JSON.parse(localStorage.getItem(storiesKey) ?? '{}');
		} catch {
			storiesSeen = {};
		}
	});

	let now = $derived(stamp(game.day, game.hour, game.minute));
	let storyGroups = $derived.by<StoryGroup[]>(() => {
		const recent = data.posts.filter((p) => now - stamp(p.day, p.hour, p.minute) <= STORY_HOURS * 60);
		const byPerson = new Map<number | null, StoryGroup>();
		for (const p of [...recent].reverse()) {
			let group = byPerson.get(p.characterId);
			if (!group) {
				group = { characterId: p.characterId, name: p.name ?? '?', image: p.image, posts: [] };
				byPerson.set(p.characterId, group);
			}
			group.posts.push(p);
		}
		const mine = byPerson.get(null);
		byPerson.delete(null);
		const others = [...byPerson.values()].sort((a, b) => {
			const seenA = storySeen(a) ? 1 : 0;
			const seenB = storySeen(b) ? 1 : 0;
			return seenA - seenB || (b.posts.at(-1)?.id ?? 0) - (a.posts.at(-1)?.id ?? 0);
		});
		return mine ? [mine, ...others] : others;
	});

	function storySeen(group: StoryGroup): boolean {
		return (storiesSeen[group.characterId ?? 'me'] ?? 0) >= (group.posts.at(-1)?.id ?? 0);
	}

	function markStory(characterId: number | null, postId: number) {
		const key = String(characterId ?? 'me');
		if ((storiesSeen[key] ?? 0) >= postId) return;
		storiesSeen = { ...storiesSeen, [key]: postId };
		if (browser) localStorage.setItem(storiesKey, JSON.stringify(storiesSeen));
	}

	function playStories(index: number) {
		storyOrder = storyGroups.map((g) => g.characterId);
		story = index;
	}

	function scrollUp() {
		top?.scrollIntoView({ block: 'nearest' });
	}

	function go(next: LensTab) {
		tab = next;
		views = [];
		error = null;
		notice = null;
		if (next === 'activity') {
			activitySince = seenTo;
			seenTo = now;
			localStorage.setItem(seenKey, String(now));
		}
		scrollUp();
	}

	function push(next: View) {
		story = null;
		views = [...views, next];
		error = null;
		scrollUp();
	}

	function back() {
		views = views.slice(0, -1);
		scrollUp();
	}

	/** What the server did, in words (likes and comments speak for themselves). */
	function describe(path: string, result: Record<string, unknown>): typeof notice {
		switch (path) {
			case 'post': {
				const bits = [`${countLabel(result.likes as number)} likes`, `${countLabel(result.gained as number)} new followers`];
				if ((result.comments as number) > 0) bits.push(`${result.comments} ${result.comments === 1 ? 'comment' : 'comments'}`);
				if ((result.followBacks as number) > 0) bits.push(`${result.followBacks} followed you back`);
				return { text: `Posted${result.trend ? ` with ${result.trend} (trending)` : ''}. ${bits.join(', ')}.` };
			}
			case 'follow':
				if (!result.following) return { text: `You unfollowed ${result.name}.` };
				return { text: result.followedBack ? `You follow ${result.name}, and they followed you back. You can message them now.` : `You follow ${result.name}. Their posts will show in your feed.` };
			case 'message':
				return { text: `You and ${result.name} got talking. They're in your phone now.`, href: `/phone/${result.characterId}`, link: 'Open the chat' };
			case 'bio':
				return { text: 'Bio saved.' };
			case 'delete':
				return { text: 'Post deleted.' };
			default:
				return null;
		}
	}

	async function run(key: string, path: string, body: object) {
		if (busy) return null;
		busy = key;
		error = null;
		try {
			const res = await fetch(`/api/games/${game.id}/social/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await res.json().catch(() => ({}));
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			const said = describe(path, result);
			if (said) notice = said;
			if (path === 'message') window.dispatchEvent(new CustomEvent('contactsUpdated'));
			if (path === 'delete' && view?.kind === 'post') views = views.slice(0, -1);
			await invalidateAll();
			return result as Record<string, unknown>;
		} catch {
			error = 'Could not reach the server';
			return null;
		} finally {
			busy = null;
		}
	}

	setLens({
		run,
		busy: () => busy,
		openProfile: (id) => {
			if (id === null && views.length === 0) go('profile');
			else push({ kind: 'profile', id });
		},
		openTag: (tag) => push({ kind: 'tag', tag }),
		openPost: (id) => push({ kind: 'post', id }),
		openStories: (id) => {
			const index = storyGroups.findIndex((g) => g.characterId === id);
			if (index >= 0) playStories(index);
		},
		account: (id) => accountsById.get(id)
	});

	let viewPost = $derived(view?.kind === 'post' ? data.posts.find((p) => p.id === view.id) : undefined);
	let tagPosts = $derived(view?.kind === 'tag' ? data.posts.filter((p) => tagsIn(p.content).includes(view.tag.toLowerCase())) : []);
	let viewTitle = $derived(
		!view
			? ''
			: view.kind === 'tag'
				? view.tag
				: view.kind === 'post'
					? 'Post'
					: view.id === null
						? data.me.name
						: (accountsById.get(view.id)?.name ?? 'Profile')
	);
	let tagTrend = $derived(view?.kind === 'tag' ? data.trends.find((t) => t.tag.toLowerCase() === view.tag.toLowerCase()) : undefined);
</script>

{#snippet figure()}
	<div title={next ? `${(next.followers - game.followers).toLocaleString('en-US')} more for ${next.label.toLowerCase()} (${formatMoney(next.weekly)} a week)` : 'Top tier'}>
		<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">{tier ? tier.label : 'Followers'}</p>
		<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">
			{game.followers.toLocaleString('en-US')}
			{#if tier}<span class="text-sm font-normal text-[var(--success)]">{formatMoney(tier.weekly)}/wk</span>{/if}
		</p>
	</div>
{/snippet}

{#snippet feed(posts: typeof data.posts)}
	<div class="space-y-4">
		{#each posts as post (post.id)}
			<PostCard {post} {data} />
		{/each}
	</div>
{/snippet}

{#snippet content()}
	<div class="@container" bind:this={top}>
		<div class="max-w-xl mx-auto">
			<div class="grid grid-cols-4 gap-1 p-1 mb-5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]" role="tablist">
				{#each TABS as t (t.id)}
					<button
						role="tab"
						aria-selected={tab === t.id && !view}
						class="relative py-2 rounded-lg text-sm font-medium transition {tab === t.id && !view
							? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
							: tab === t.id
								? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]'
								: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
						onclick={() => go(t.id)}
					>
						{t.label}
						{#if t.id === 'activity' && unseen > 0}
							<span class="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-[var(--like)] text-[0.65rem] leading-[1.1rem] font-bold text-[var(--text-primary)] tabular-nums" aria-label="{unseen} new">{unseen}</span>
						{/if}
					</button>
				{/each}
			</div>

			{#if notice}
				<div class="mb-5 p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">
					{notice.text}
					{#if notice.href}<a href={notice.href} class="ml-1 font-semibold underline underline-offset-2">{notice.link}</a>{/if}
				</div>
			{/if}
			{#if error}
				<div class="mb-5 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
			{/if}

			{#if view}
				<div class="flex items-center gap-2 mb-4">
					<button
						type="button"
						class="p-1.5 -ml-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
						onclick={back}
						aria-label="Back"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
						</svg>
					</button>
					<h2 class="text-base font-semibold text-[var(--text-primary)] truncate">{viewTitle}</h2>
				</div>

				{#if view.kind === 'profile'}
					{#key view.id}
						<ProfileView {data} characterId={view.id} />
					{/key}
				{:else if view.kind === 'post'}
					{#if viewPost}
						<PostCard post={viewPost} {data} open />
					{:else}
						<p class="text-sm text-[var(--text-muted)]">That post is gone.</p>
					{/if}
				{:else}
					<p class="mb-4 text-sm text-[var(--text-muted)]">
						{#if tagTrend}Trending today: {tagTrend.why} · {countLabel(tagTrend.posts)} posts in the city.{:else}Not trending today.{/if}
						{tagPosts.length} in your feed.
					</p>
					{#if tagPosts.length === 0}
						<p class="text-sm text-[var(--text-muted)]">Nobody you follow has used it yet. Be the first.</p>
					{:else}
						{@render feed(tagPosts)}
					{/if}
				{/if}
			{:else if tab === 'home'}
				{#if storyGroups.length > 0}
					<div class="flex gap-4 overflow-x-auto pb-4 mb-1 -mx-1 px-1" aria-label="Stories">
						{#each storyGroups as group, i (group.characterId ?? 'me')}
							<button type="button" class="flex flex-col items-center gap-1 w-16 flex-shrink-0" onclick={() => playStories(i)}>
								<Avatar image={group.image} name={group.name} size="w-14 h-14" text="text-xl" ring={storySeen(group) ? 'seen' : 'new'} mine={group.characterId === null} />
								<span class="w-full text-[0.7rem] text-center truncate {storySeen(group) ? 'text-[var(--text-muted)]' : 'text-[var(--text-primary)]'}">
									{group.characterId === null ? 'Your story' : group.name}
								</span>
							</button>
						{/each}
					</div>
				{/if}

				<Composer {data} onPosted={() => scrollUp()} />

				<div class="mt-5">
					{#if data.posts.length === 0}
						<p class="text-sm text-[var(--text-muted)]">
							Nothing yet. The people in your phone post as the day goes on; follow people on Explore, or post something yourself.
						</p>
					{:else}
						{@render feed(data.posts)}
					{/if}
				</div>
			{:else if tab === 'explore'}
				<ExploreTab {data} />
			{:else if tab === 'activity'}
				<ActivityTab {data} seenTo={activitySince} />
			{:else}
				<ProfileView {data} characterId={null} />
			{/if}
		</div>
	</div>

	{#if story !== null && storyPlaying.length > 0}
		<StoryViewer groups={storyPlaying} start={Math.min(story, storyPlaying.length - 1)} {data} onSeen={markStory} onClose={() => (story = null)} />
	{/if}
{/snippet}

{#if embedded}
	<div class="mb-5 text-center">{@render figure()}</div>
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title={SOCIAL_APP_NAME} subtitle="What everyone's up to · nothing here takes time" clock={game} money={game.money}>
			{@render figure()}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
