<script lang="ts">
	import { onMount } from 'svelte';
	import Avatar from './Avatar.svelte';
	import { STORY_SECONDS } from '$lib/game/lens';
	import { agoLabel, captionParts, getLens, type LensData, type StoryGroup } from './shared';

	/**
	 * Stories, full screen over the app: someone's posts from the last day one
	 * after another (STORY_SECONDS each, bars along the top), then the next
	 * person's. Tap the right of it for the next, the left for the one before;
	 * Escape or ✕ closes. Inside the phone it fills the phone.
	 */
	let {
		groups,
		start,
		data,
		onSeen,
		onClose
	}: {
		groups: StoryGroup[];
		/** Index into `groups` to start from. */
		start: number;
		data: LensData;
		onSeen: (characterId: number | null, postId: number) => void;
		onClose: () => void;
	} = $props();

	const lens = getLens();
	let groupIndex = $state(0);
	let postIndex = $state(0);
	let paused = $state(false);
	let reducedMotion = $state(false);
	let dialog = $state<HTMLDivElement | null>(null);

	let group = $derived(groups[groupIndex]);
	let post = $derived(group?.posts[postIndex]);

	onMount(() => {
		groupIndex = start;
		reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		dialog?.focus();
	});

	$effect(() => {
		if (post) onSeen(group.characterId, post.id);
	});

	// With reduced motion there's no running bar to end on: a timer instead
	$effect(() => {
		if (!reducedMotion || paused || !post) return;
		void post.id;
		const timer = setTimeout(next, STORY_SECONDS * 1000);
		return () => clearTimeout(timer);
	});

	function next() {
		if (postIndex < group.posts.length - 1) postIndex++;
		else if (groupIndex < groups.length - 1) {
			groupIndex++;
			postIndex = 0;
		} else onClose();
	}

	function previous() {
		if (postIndex > 0) postIndex--;
		else if (groupIndex > 0) {
			groupIndex--;
			postIndex = groups[groupIndex].posts.length - 1;
		}
	}

	function onKey(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onClose();
		} else if (event.key === 'ArrowRight') next();
		else if (event.key === 'ArrowLeft') previous();
	}
</script>

{#if group && post}
	<div
		bind:this={dialog}
		class="fixed inset-0 z-50 bg-[var(--bg-primary)] flex items-center justify-center outline-none"
		role="dialog"
		aria-modal="true"
		aria-label="{group.name}'s story"
		tabindex="-1"
		onkeydown={onKey}
	>
		<div class="relative w-full h-full max-w-md mx-auto flex flex-col">
			<!-- Progress, one bar per post -->
			<div class="absolute top-0 inset-x-0 z-10 flex gap-1 px-3 pt-3">
				{#each group.posts as p, i (p.id)}
					<div class="flex-1 h-0.5 rounded-full bg-[var(--text-primary)]/30 overflow-hidden">
						{#if i < postIndex}
							<div class="h-full bg-[var(--text-primary)]"></div>
						{:else if i === postIndex}
							{#key `${groupIndex}:${postIndex}`}
								<div
									class="h-full bg-[var(--text-primary)] origin-left"
									style="animation: story-progress {STORY_SECONDS}s linear forwards; animation-play-state: {paused ? 'paused' : 'running'}"
									onanimationend={next}
								></div>
							{/key}
						{/if}
					</div>
				{/each}
			</div>

			<div class="absolute top-6 inset-x-0 z-10 flex items-center gap-3 px-4 py-2 bg-gradient-to-b from-[var(--bg-primary)]/70 to-transparent">
				<button type="button" class="flex items-center gap-2 min-w-0" onclick={() => lens.openProfile(group.characterId)}>
					<Avatar image={group.image} name={group.name} size="w-8 h-8" text="text-sm" mine={group.characterId === null} />
					<span class="text-sm font-semibold text-[var(--text-primary)] truncate">{group.characterId === null ? 'Your story' : group.name}</span>
				</button>
				<span class="text-xs text-[var(--text-secondary)] tabular-nums">{agoLabel(post.day, post.hour, post.minute, data.game)} · {post.place}</span>
				<button
					type="button"
					class="ml-auto p-2 rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]"
					onclick={onClose}
					aria-label="Close stories"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<!-- The post: its photo, or its words on a plain card -->
			<div class="relative flex-1 min-h-0 flex items-center justify-center">
				{#if post.photo}
					<img src={post.photo} alt="{group.name}'s photo at {post.place}" class="absolute inset-0 w-full h-full object-cover" />
					<div class="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-[var(--bg-primary)]/90 to-transparent"></div>
				{:else}
					<div class="absolute inset-0 bg-gradient-to-br from-[var(--bg-tertiary)] to-[var(--bg-primary)]"></div>
				{/if}
				<p class="relative z-[1] px-8 {post.photo ? 'self-end pb-16 text-base' : 'text-2xl font-semibold text-center'} text-[var(--text-primary)] whitespace-pre-line">
					{#each captionParts(post.content) as part, i (i)}
						{#if part.tag}<span class="text-[var(--accent-secondary)]">{part.text}</span>{:else}{part.text}{/if}
					{/each}
				</p>

				<!-- Tap zones: back on the left third, on everywhere else; hold to pause -->
				<button
					type="button"
					class="absolute inset-y-0 left-0 w-1/3 z-[2]"
					aria-label="Previous"
					onclick={previous}
					onpointerdown={() => (paused = true)}
					onpointerup={() => (paused = false)}
					onpointerleave={() => (paused = false)}
				></button>
				<button
					type="button"
					class="absolute inset-y-0 right-0 w-2/3 z-[2]"
					aria-label="Next"
					onclick={next}
					onpointerdown={() => (paused = true)}
					onpointerup={() => (paused = false)}
					onpointerleave={() => (paused = false)}
				></button>
			</div>

			{#if post.characterId !== null}
				<div class="absolute bottom-0 inset-x-0 z-[3] flex items-center justify-end gap-4 px-4 py-3">
					<button
						type="button"
						class="p-2 rounded-full {post.liked ? 'text-[var(--like)]' : 'text-[var(--text-primary)]'}"
						aria-pressed={post.liked}
						aria-label={post.liked ? 'Unlike' : 'Like'}
						disabled={lens.busy() !== null}
						onclick={() => lens.run(`like:${post.id}`, 'like', { postId: post.id })}
					>
						<svg class="w-6 h-6" fill={post.liked ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
						</svg>
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}
