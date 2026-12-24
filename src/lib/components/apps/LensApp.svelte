<script lang="ts">
	import { onMount, tick } from 'svelte';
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
		/** Inside the phone: no page header (your followers are on your Profile). */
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
	// How far down each page under the open view was left (the tab's first), for Back
	let leftAt: number[] = [];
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
		// A reply to a comment of yours has been written (MainLayout hears of it)
		const reload = () => invalidateAll();
		window.addEventListener('lensUpdated', reload);
		return () => window.removeEventListener('lensUpdated', reload);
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

	/** What scrolls the app: the phone's screen, the computer's window or the page. */
	function scroller(): HTMLElement | null {
		let el = top?.parentElement ?? null;
		while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
		return el;
	}

	/** Scroll there once what's on screen has changed. */
	async function scrollTo(y: number) {
		await tick();
		scroller()?.scrollTo(0, y);
	}

	function scrollUp() {
		scrollTo(0);
	}

	function go(next: LensTab) {
		tab = next;
		views = [];
		leftAt = [];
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
		leftAt.push(scroller()?.scrollTop ?? 0);
		views = [...views, next];
		error = null;
		scrollUp();
	}

	function back() {
		views = views.slice(0, -1);
		scrollTo(leftAt.pop() ?? 0);
	}

	/** The phone's back button: up a level in here, or false when already at the top. */
	export function goBack(): boolean {
		if (views.length === 0) return false;
		back();
		return true;
	}

	function dismiss() {
		error = null;
		notice = null;
	}

	// It goes away by itself, as the toast for a new text does
	$effect(() => {
		if (!error && !notice) return;
		const timer = setTimeout(dismiss, 8000);
		return () => clearTimeout(timer);
	});

	/** What the server did, in words (posts, likes and comments speak for themselves). */
	function describe(path: string, result: Record<string, unknown>): typeof notice {
		switch (path) {
			case 'follow':
				if (!result.following) return { text: `You unfollowed ${result.name}.` };
				return { text: `You follow ${result.name}. Their posts will show in your feed, and if they follow you back you'll see it in Activity.` };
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
		dismiss();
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
			if (path === 'delete' && view?.kind === 'post') back();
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

	// Home is everyone's recent posts; people you don't follow yet show as Suggested
	let homeFeed = $derived(data.posts);

	function titleOf(view: View): string {
		if (view.kind === 'tag') return view.tag;
		if (view.kind === 'post') return 'Post';
		return view.id === null ? data.me.name : (accountsById.get(view.id)?.name ?? 'Profile');
	}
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

			<!-- What an action did, floating over the page: under the tabs, or at the
			     top of the screen once they're scrolled away -->
			<div class="sticky top-3 z-20 h-0">
				{#if error || notice}
					<div
						class="flex items-start gap-2 p-3 rounded-2xl border bg-[var(--bg-tertiary)] shadow-lg text-sm animate-slide-up {error
							? 'border-[var(--error)]/40 text-[var(--error)]'
							: 'border-[var(--border-primary)] text-[var(--text-primary)]'}"
						role={error ? 'alert' : 'status'}
					>
						<p class="min-w-0 flex-1">
							{#if error}
								{error}
							{:else if notice}
								{notice.text}
								{#if notice.href}<a href={notice.href} class="ml-1 font-semibold underline underline-offset-2">{notice.link}</a>{/if}
							{/if}
						</p>
						<button
							type="button"
							onclick={dismiss}
							class="p-1 -m-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] transition flex-shrink-0"
							aria-label="Dismiss"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
							</svg>
						</button>
					</div>
				{/if}
			</div>

			<!-- Whatever is under the open view stays as you left it, only hidden -->
			<div hidden={view !== null}>
				{#if tab === 'home'}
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
						{#if homeFeed.length === 0}
							<p class="text-sm text-[var(--text-muted)]">
								Nothing yet. People post as the day goes on (from 08:00), or post something yourself.
							</p>
						{:else}
							{@render feed(homeFeed)}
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
			{#each views as view, depth (depth)}
				<div hidden={depth < views.length - 1}>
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
						<h2 class="text-base font-semibold text-[var(--text-primary)] truncate">{titleOf(view)}</h2>
					</div>

					{#if view.kind === 'profile'}
						{#key view.id}
							<ProfileView {data} characterId={view.id} />
						{/key}
					{:else if view.kind === 'post'}
						{@const viewPost = data.posts.find((p) => p.id === view.id)}
						{#if viewPost}
							<PostCard post={viewPost} {data} open />
						{:else}
							<p class="text-sm text-[var(--text-muted)]">That post is gone.</p>
						{/if}
					{:else}
						{@const tag = view.tag.toLowerCase()}
						{@const tagPosts = data.posts.filter((p) => tagsIn(p.content).includes(tag))}
						{@const tagTrend = data.trends.find((t) => t.tag.toLowerCase() === tag)}
						<p class="mb-4 text-sm text-[var(--text-muted)]">
							{#if tagTrend}Trending today: {tagTrend.why} · {countLabel(tagTrend.posts)} posts in the city.{:else}Not trending today.{/if}
							{tagPosts.length} this week.
						</p>
						{#if tagPosts.length === 0}
							<p class="text-sm text-[var(--text-muted)]">Nobody has used it lately. Be the first.</p>
						{:else}
							{@render feed(tagPosts)}
						{/if}
					{/if}
				</div>
			{/each}
		</div>
	</div>

	{#if story !== null && storyPlaying.length > 0}
		<StoryViewer groups={storyPlaying} start={Math.min(story, storyPlaying.length - 1)} {data} onSeen={markStory} onClose={() => (story = null)} />
	{/if}
{/snippet}

{#if embedded}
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
