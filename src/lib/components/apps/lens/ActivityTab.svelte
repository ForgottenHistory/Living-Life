<script lang="ts">
	import Avatar from './Avatar.svelte';
	import FollowButton from './FollowButton.svelte';
	import { stamp } from '$lib/game/lens';
	import { CARD, agoLabel, getLens, type LensData } from './shared';

	/**
	 * Activity: who liked and commented on your posts, replied under a post
	 * you commented on, or followed you, newest first. Ones since you
	 * last looked are marked.
	 */
	let { data, seenTo }: { data: LensData; seenTo: number } = $props();

	const lens = getLens();

	const VERB = {
		like: 'liked your post.',
		comment: 'commented:',
		reply: 'replied:',
		follow: 'started following you.'
	} as const;

	function thumb(postId: number | null): string | null {
		if (postId === null) return null;
		return data.posts.find((p) => p.id === postId)?.photo ?? null;
	}
</script>

{#if data.notices.length === 0}
	<p class="text-sm text-[var(--text-muted)]">
		Nothing yet. Post something and people will react, even ones you've never met; follow people and some will follow you back.
	</p>
{:else}
	<div class="{CARD} divide-y divide-[var(--border-primary)]">
		{#each data.notices as n, i (i)}
			{@const fresh = stamp(n.day, n.hour, n.minute) > seenTo}
			{@const account = lens.account(n.characterId)}
			<div class="flex items-center gap-3 px-4 py-3 {fresh ? 'bg-[var(--bg-tertiary)]/60' : ''}">
				<button type="button" class="rounded-full" onclick={() => lens.openProfile(n.characterId)} aria-label="{n.name}'s profile">
					<Avatar image={n.image} name={n.name} />
				</button>
				<button
					type="button"
					class="min-w-0 flex-1 text-left text-sm"
					onclick={() => (n.postId !== null ? lens.openPost(n.postId) : lens.openProfile(n.characterId))}
				>
					<span class="font-semibold text-[var(--text-primary)]">{n.name}</span>
					<span class="text-[var(--text-secondary)]">{VERB[n.kind]}</span>
					{#if n.text}<span class="text-[var(--text-primary)]">{n.text}</span>{/if}
					<span class="text-xs text-[var(--text-muted)] tabular-nums">{agoLabel(n.day, n.hour, n.minute, data.game)}</span>
				</button>
				{#if n.kind === 'follow' && account && !account.isContact}
					<FollowButton {account} />
				{:else if thumb(n.postId)}
					<img src={thumb(n.postId)} alt="" class="w-11 h-11 rounded-md object-cover flex-shrink-0" />
				{/if}
			</div>
		{/each}
	</div>
{/if}
