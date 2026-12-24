<script lang="ts">
	import Avatar from './Avatar.svelte';
	import FollowButton from './FollowButton.svelte';
	import { CAPTION_MAX } from '$lib/game/apps';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { phaseAt, timeLabel } from '$lib/game/clock';
	import { DRAMA_LABEL, DRAMA_TEXT, ICON_BUTTON, INPUT, agoLabel, captionParts, countLabel, getLens, whenLabel, type LensData, type LensPost } from './shared';

	/**
	 * One post: who and where, the photo (double click to like) or the text
	 * big like a tweet, the caption with its hashtags as links, likes and who
	 * you know liked it, comments (the last two until you open them all) and a
	 * box to add yours. Your own posts show the followers they brought and can
	 * be deleted. Someone you don't follow yet is marked Suggested, with Follow.
	 */
	let { post, data, open = false }: { post: LensPost; data: LensData; open?: boolean } = $props();

	const lens = getLens();
	let game = $derived(data.game);
	let mine = $derived(post.characterId === null);
	let account = $derived(post.characterId === null ? undefined : lens.account(post.characterId));
	let handle = $derived(mine ? data.me.handle : (account?.handle ?? ''));

	let showAll = $state(false);
	let comment = $state('');
	let commenting = $state(false);
	let pop = $state(0);
	let confirmDelete = $state(false);
	let input = $state<HTMLInputElement | null>(null);

	// The last two comments until you ask for all of them (all of them on the post's own view)
	let shown = $derived(open || showAll ? post.comments : post.comments.slice(-2));

	// "Liked by you, Mara and 23 others": the names you'd know first
	let likedLine = $derived.by(() => {
		const names = [...(!mine && post.liked ? ['you'] : []), ...post.likedBy.map((l) => l.name)];
		if (names.length === 0) return null;
		const first = names.slice(0, 2);
		const rest = post.likes - first.length;
		if (rest > 0) return `${first.join(', ')} and ${countLabel(rest)} ${rest === 1 ? 'other' : 'others'}`;
		return first.join(' and ');
	});

	async function like() {
		if (mine) return;
		await lens.run(`like:${post.id}`, 'like', { postId: post.id });
	}

	// A double click on the photo likes it (never unlikes), with the heart
	function doubleLike() {
		if (mine) return;
		pop++;
		if (!post.liked) like();
	}

	async function send() {
		const result = await lens.run(`comment:${post.id}`, 'comment', { postId: post.id, text: comment });
		if (result) {
			comment = '';
			showAll = true;
		}
	}

	async function remove() {
		confirmDelete = false;
		await lens.run(`delete:${post.id}`, 'delete', { postId: post.id });
	}

	function startComment() {
		commenting = true;
		queueMicrotask(() => input?.focus());
	}
</script>

<article class="rounded-xl border bg-[var(--bg-secondary)] overflow-hidden {mine ? 'border-[var(--border-secondary)]' : 'border-[var(--border-primary)]'}">
	<header class="flex items-center gap-3 px-4 pt-3 pb-3">
		<button type="button" class="rounded-full" onclick={() => lens.openProfile(post.characterId)} aria-label="{post.name}'s profile">
			<Avatar image={post.image} name={post.name ?? '?'} mine={mine} />
		</button>
		<div class="min-w-0 flex-1">
			<p class="text-sm leading-tight truncate">
				<button type="button" class="font-semibold text-[var(--text-primary)] hover:underline underline-offset-2" onclick={() => lens.openProfile(post.characterId)}>
					{post.name}
				</button>
				<span class="text-[var(--text-muted)]">{handle}</span>
			</p>
			<p class="text-xs text-[var(--text-muted)] truncate" title={whenLabel(post.day, post.hour, post.minute, game.day)}>
				{#if !post.inFeed}<span class="text-[var(--text-secondary)]">Suggested</span>&nbsp;·&#32;{/if}<span class={PHASE_TEXT[phaseAt(post.hour).id]}>{agoLabel(post.day, post.hour, post.minute, game)}</span> · {post.place}
				{#if post.about}·&#32;<button type="button" class="{DRAMA_TEXT[post.about.tone]} hover:underline underline-offset-2" onclick={() => lens.openProfile(post.about!.characterId)}>{DRAMA_LABEL[post.about.tone]} {post.about.name}</button>{/if}
			</p>
		</div>
		{#if !post.inFeed && account}
			<FollowButton {account} />
		{/if}
		{#if mine}
			{#if confirmDelete}
				<div class="flex items-center gap-2 text-xs">
					<button type="button" class="text-[var(--error)] hover:underline" onclick={remove}>Delete</button>
					<button type="button" class="text-[var(--text-muted)] hover:underline" onclick={() => (confirmDelete = false)}>Keep</button>
				</div>
			{:else}
				<button type="button" class="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]" onclick={() => (confirmDelete = true)} aria-label="Delete this post">
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
					</svg>
				</button>
			{/if}
		{/if}
	</header>

	{#if post.photo}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="relative bg-[var(--bg-tertiary)] select-none" ondblclick={doubleLike}>
			<img src={post.photo} alt="{post.name}'s photo at {post.place}" class="w-full aspect-[4/3] object-cover" loading="lazy" />
			{#key pop}
				{#if pop > 0}
					<div class="absolute inset-0 flex items-center justify-center pointer-events-none">
						<svg class="w-24 h-24 text-[var(--like)] drop-shadow-lg animate-heart-pop" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
						</svg>
					</div>
				{/if}
			{/key}
		</div>
	{/if}

	<div class="px-4 {post.photo ? 'pt-3' : ''} pb-4">
		{#if !post.photo}
			<!-- A text post reads big, like a tweet -->
			<p class="text-[1.05rem] leading-snug text-[var(--text-primary)] whitespace-pre-line mb-3">
				{#each captionParts(post.content) as part, i (i)}
					{#if part.tag}<button type="button" class="text-[var(--accent-secondary)] hover:underline" onclick={() => lens.openTag(part.text)}>{part.text}</button>{:else}{part.text}{/if}
				{/each}
			</p>
		{/if}

		<div class="flex items-center gap-5 text-sm tabular-nums">
			{#if mine}
				<span class="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
					</svg>
					{countLabel(post.likes)}
				</span>
			{:else}
				<button
					type="button"
					class="{ICON_BUTTON} {post.liked ? 'text-[var(--like)] hover:text-[var(--like)]' : ''}"
					disabled={lens.busy() !== null}
					aria-pressed={post.liked}
					aria-label={post.liked ? 'Unlike' : 'Like'}
					onclick={like}
				>
					<svg class="w-5 h-5" fill={post.liked ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
					</svg>
					{countLabel(post.likes)}
				</button>
			{/if}
			<button type="button" class={ICON_BUTTON} onclick={startComment} aria-label="Comment">
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
				</svg>
				{post.comments.length}
			</button>
			{#if mine && post.followersGained > 0}
				<span class="ml-auto text-xs text-[var(--success)]">+{countLabel(post.followersGained)} followers</span>
			{/if}
		</div>

		{#if likedLine}
			<p class="mt-2 text-sm text-[var(--text-secondary)]">Liked by <span class="text-[var(--text-primary)]">{likedLine}</span></p>
		{/if}

		{#if post.photo}
			<p class="mt-2 text-sm text-[var(--text-primary)] whitespace-pre-line">
				<button type="button" class="font-semibold mr-1 hover:underline underline-offset-2" onclick={() => lens.openProfile(post.characterId)}>{post.name}</button>
				{#each captionParts(post.content) as part, i (i)}
					{#if part.tag}<button type="button" class="text-[var(--accent-secondary)] hover:underline" onclick={() => lens.openTag(part.text)}>{part.text}</button>{:else}{part.text}{/if}
				{/each}
			</p>
		{/if}

		{#if post.comments.length > shown.length}
			<button type="button" class="mt-2 text-sm text-[var(--text-muted)] hover:text-[var(--text-secondary)]" onclick={() => (showAll = true)}>
				View all {post.comments.length} comments
			</button>
		{/if}
		{#if shown.length > 0}
			<div class="mt-2 space-y-1">
				{#each shown as c (c.id)}
					<p class="text-sm">
						{#if c.characterId === null}
							<span class="font-semibold text-[var(--text-primary)]">{data.me.name}</span>
						{:else}
							<button type="button" class="font-semibold text-[var(--text-primary)] hover:underline underline-offset-2" onclick={() => lens.openProfile(c.characterId)}>{c.name}</button>
						{/if}
						<span class="text-[var(--text-secondary)]">{c.content}</span>
						<span class="text-xs text-[var(--text-muted)] tabular-nums">{timeLabel(c.hour, c.minute)}</span>
					</p>
				{/each}
			</div>
		{/if}

		{#if commenting || open}
			<form
				class="mt-3 flex gap-2"
				onsubmit={(e) => {
					e.preventDefault();
					send();
				}}
			>
				<input
					bind:this={input}
					bind:value={comment}
					type="text"
					maxlength={CAPTION_MAX}
					placeholder={mine ? 'Reply to the comments…' : `Comment as ${data.me.name}…`}
					aria-label="Comment on {post.name}'s post"
					class={INPUT}
				/>
				<button type="submit" class="px-3 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-40" disabled={lens.busy() !== null || !comment.trim()}>
					{lens.busy() === `comment:${post.id}` ? '…' : 'Post'}
				</button>
			</form>
		{/if}
	</div>
</article>
