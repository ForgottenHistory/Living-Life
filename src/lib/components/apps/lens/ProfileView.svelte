<script lang="ts">
	import Avatar from './Avatar.svelte';
	import FollowButton from './FollowButton.svelte';
	import PostCard from './PostCard.svelte';
	import { BIO_MAX } from '$lib/game/lens';
	import { influencerTier, nextInfluencerTier } from '$lib/game/apps';
	import { formatMoney } from '$lib/game/money';
	import { isFriendly } from '$lib/game/drama';
	import { CARD, INPUT, captionParts, countLabel, getLens, type LensData } from './shared';

	/**
	 * A profile: yours (null) or someone's. Portrait, posts / followers /
	 * following, the bio, their friends and rivals, Follow and Message (contacts open the thread;
	 * someone who follows you back can be messaged, which puts them in your
	 * phone), then their posts as a grid or a list. Yours adds your bio to
	 * edit and how far the next influencer tier is.
	 */
	let { data, characterId }: { data: LensData; characterId: number | null } = $props();

	const lens = getLens();
	let mine = $derived(characterId === null);
	let account = $derived(characterId === null ? undefined : lens.account(characterId));
	let posts = $derived(data.posts.filter((p) => p.characterId === characterId));
	let tier = $derived(influencerTier(data.game.followers));
	let next = $derived(nextInfluencerTier(data.game.followers));

	// Friends and rivals among the other characters
	let circles = $derived(
		[
			{ label: 'Friends with', tone: 'text-[var(--success)]', ties: (account?.ties ?? []).filter((t) => isFriendly(t.level.id)) },
			{ label: 'Beef with', tone: 'text-[var(--error)]', ties: (account?.ties ?? []).filter((t) => !isFriendly(t.level.id)) }
		].filter((c) => c.ties.length > 0)
	);

	let layout = $state<'grid' | 'list'>('grid');
	let editing = $state(false);
	let bio = $state('');

	let name = $derived(mine ? data.me.name : (account?.name ?? 'Someone'));
	let image = $derived(mine ? data.me.image : (account?.image ?? null));
	let handle = $derived(mine ? data.me.handle : (account?.handle ?? ''));
	let followers = $derived(mine ? data.me.followers : (account?.followers ?? 0));
	let following = $derived(mine ? data.me.following : (account?.following ?? 0));
	let about = $derived(mine ? data.me.bio : (account?.bio ?? ''));

	function edit() {
		bio = data.me.bio;
		editing = true;
	}

	async function saveBio() {
		if (await lens.run('bio', 'bio', { bio })) editing = false;
	}
</script>

<div class="space-y-5">
	<div class="flex items-center gap-5">
		<Avatar {image} {name} size="w-20 h-20" text="text-3xl" mine={mine} />
		<div class="flex-1 grid grid-cols-3 text-center">
			<div>
				<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums">{posts.length}</p>
				<p class="text-xs text-[var(--text-muted)]">posts</p>
			</div>
			<div>
				<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums">{countLabel(followers)}</p>
				<p class="text-xs text-[var(--text-muted)]">followers</p>
			</div>
			<div>
				<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums">{countLabel(following)}</p>
				<p class="text-xs text-[var(--text-muted)]">following</p>
			</div>
		</div>
	</div>

	<div>
		<p class="font-semibold text-[var(--text-primary)]">{name}</p>
		<p class="text-sm text-[var(--text-muted)]">
			{handle}{#if account?.followsYou && !account.isContact}<span class="ml-2 px-1.5 py-0.5 rounded bg-[var(--bg-tertiary)] text-xs text-[var(--text-secondary)]">Follows you</span>{/if}
		</p>
		{#if mine && tier}
			<p class="mt-1 text-xs text-[var(--success)]">{tier.label} · {formatMoney(tier.weekly)} a week from sponsors</p>
		{/if}
		{#if editing}
			<textarea bind:value={bio} maxlength={BIO_MAX} rows="3" aria-label="Your bio" class="{INPUT} mt-3 resize-none"></textarea>
			<div class="mt-2 flex items-center justify-end gap-3">
				<span class="text-xs text-[var(--text-muted)] tabular-nums mr-auto">{BIO_MAX - bio.length}</span>
				<button type="button" class="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]" onclick={() => (editing = false)}>Cancel</button>
				<button type="button" class="px-4 py-1.5 rounded-lg text-sm font-semibold bg-[var(--accent-primary)] text-[var(--on-accent)] disabled:opacity-50" disabled={lens.busy() !== null} onclick={saveBio}>Save</button>
			</div>
		{:else if about}
			<p class="mt-2 text-sm text-[var(--text-secondary)] whitespace-pre-line">{about}</p>
		{:else if mine}
			<p class="mt-2 text-sm text-[var(--text-muted)]">No bio yet.</p>
		{/if}
		{#each circles as circle (circle.label)}
			<p class="mt-2 text-sm text-[var(--text-secondary)]">
				<span class={circle.tone}>{circle.label}</span>
				{#each circle.ties as tie, i (tie.characterId)}{#if i > 0}{', '}{/if}<button
						type="button"
						class="font-semibold text-[var(--text-primary)] hover:underline underline-offset-2"
						title={tie.level.label}
						onclick={() => lens.openProfile(tie.characterId)}>{tie.name}</button>{/each}
			</p>
		{/each}
	</div>

	<div class="flex gap-2">
		{#if mine}
			{#if !editing}
				<button type="button" class="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:border-[var(--border-secondary)]" onclick={edit}>
					Edit bio
				</button>
			{/if}
		{:else if account}
			<FollowButton {account} wide />
			{#if account.isContact}
				<a href="/phone/{account.characterId}" class="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:border-[var(--border-secondary)]">
					Message
				</a>
			{:else}
				<button
					type="button"
					class="flex-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] hover:border-[var(--border-secondary)] disabled:opacity-40 disabled:cursor-not-allowed"
					disabled={!account.followsYou || lens.busy() !== null}
					title={account.followsYou ? `Start talking: ${account.name} goes in your phone` : `${account.name} has to follow you back first`}
					onclick={() => lens.run(`message:${account.characterId}`, 'message', { characterId: account.characterId })}
				>
					{lens.busy() === `message:${account.characterId}` ? '…' : 'Message'}
				</button>
			{/if}
		{/if}
	</div>
	{#if account && !account.isContact && !account.followsYou}
		<p class="-mt-3 text-xs text-[var(--text-muted)]">You can message {account.name} once they follow you back.</p>
	{/if}

	{#if mine && next}
		<div class="{CARD} p-3">
			<div class="flex justify-between text-xs text-[var(--text-muted)]">
				<span>{(next.followers - data.game.followers).toLocaleString('en-US')} more for {next.label.toLowerCase()}</span>
				<span>{formatMoney(next.weekly)} a week</span>
			</div>
			<div class="mt-2 h-1.5 rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
				<div class="h-full bg-[var(--success)]" style="width: {Math.min(100, (data.game.followers / next.followers) * 100)}%"></div>
			</div>
		</div>
	{/if}

	<!-- Grid or list -->
	<div class="grid grid-cols-2 border-b border-[var(--border-primary)]" role="tablist">
		{#each [{ id: 'grid', label: 'Grid' }, { id: 'list', label: 'Posts' }] as const as t (t.id)}
			<button
				type="button"
				role="tab"
				aria-selected={layout === t.id}
				class="py-2 text-sm font-medium border-b-2 -mb-px transition {layout === t.id
					? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
					: 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
				onclick={() => (layout = t.id)}
			>
				{t.label}
			</button>
		{/each}
	</div>

	{#if posts.length === 0}
		<p class="text-sm text-[var(--text-muted)] text-center py-6">
			{#if mine}You haven't posted yet.{:else}No posts this week.{/if}
		</p>
	{:else if layout === 'grid'}
		<div class="grid grid-cols-3 gap-0.5 rounded-xl overflow-hidden">
			{#each posts as post (post.id)}
				<button type="button" class="relative aspect-square bg-[var(--bg-tertiary)] overflow-hidden group" onclick={() => lens.openPost(post.id)} aria-label="Open the post">
					{#if post.photo}
						<img src={post.photo} alt="" class="w-full h-full object-cover group-hover:opacity-80 transition" loading="lazy" />
					{:else}
						<span class="absolute inset-0 p-2 text-[0.7rem] leading-tight text-left text-[var(--text-secondary)] line-clamp-6 group-hover:text-[var(--text-primary)]">
							{captionParts(post.content).map((p) => p.text).join('')}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	{:else}
		<div class="space-y-4">
			{#each posts as post (post.id)}
				<PostCard {post} {data} />
			{/each}
		</div>
	{/if}
</div>
