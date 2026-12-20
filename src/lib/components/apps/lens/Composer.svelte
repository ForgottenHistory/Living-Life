<script lang="ts">
	import Avatar from './Avatar.svelte';
	import { PRIMARY_BUTTON } from '$lib/components/game/buttons';
	import { CAPTION_MAX, postReach } from '$lib/game/apps';
	import { getLocation } from '$lib/game/city';
	import { postPhoto, trendIn } from '$lib/game/lens';
	import { CARD, getLens, type LensData } from './shared';

	/**
	 * Posting, from where you are: a caption, a photo of the place if there's
	 * one to take, today's trending tags to drop in, and what the post is
	 * worth in reach as you write it. Folded to one line until you start.
	 */
	let { data, onPosted }: { data: LensData; onPosted: (result: Record<string, unknown>) => void } = $props();

	const lens = getLens();
	let game = $derived(data.game);
	let place = $derived(getLocation(game.locationId));
	let photoUrl = $derived(postPhoto(game.locationId, game.hour));

	let open = $state(false);
	let caption = $state('');
	let withPhoto = $state(true);
	let area = $state<HTMLTextAreaElement | null>(null);

	let photo = $derived(withPhoto && photoUrl !== null);
	let trend = $derived(trendIn(caption, data.trends));
	let reach = $derived(postReach(game, { photo, trending: !!trend }));
	let reachTotal = $derived(reach.reduce((sum, r) => sum + r.value, 0));

	function start() {
		open = true;
		queueMicrotask(() => area?.focus());
	}

	function addTag(tag: string) {
		if (trendIn(caption, [{ tag, posts: 0, why: '' }])) return;
		caption = `${caption.trimEnd()}${caption.trim() ? ' ' : ''}${tag}`.slice(0, CAPTION_MAX);
		area?.focus();
	}

	async function post() {
		const result = await lens.run('post', 'post', { caption, photo });
		if (!result) return;
		caption = '';
		open = false;
		onPosted(result);
	}
</script>

<div class="{CARD} p-4">
	<div class="flex gap-3">
		<Avatar image={data.me.image} name={data.me.name} mine />
		{#if !open}
			<button
				type="button"
				class="flex-1 text-left px-4 py-2.5 rounded-full bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-sm text-[var(--text-muted)] hover:border-[var(--border-secondary)] transition"
				onclick={start}
			>
				What's happening at {place.name}?
			</button>
		{:else}
			<div class="flex-1 min-w-0">
				<textarea
					bind:this={area}
					bind:value={caption}
					maxlength={CAPTION_MAX}
					rows="3"
					placeholder="What's happening at {place.name}?"
					aria-label="Caption"
					class="w-full bg-transparent text-[var(--text-primary)] placeholder-[var(--text-muted)] resize-none focus:outline-none"
				></textarea>

				{#if photoUrl}
					<div class="relative mt-1 rounded-xl overflow-hidden border border-[var(--border-primary)] {photo ? '' : 'opacity-40'}">
						<img src={photoUrl} alt="{place.name} right now" class="w-full aspect-[4/3] object-cover" />
						<button
							type="button"
							class="absolute top-2 right-2 px-2.5 py-1 rounded-full bg-[var(--bg-primary)]/80 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-primary)]"
							onclick={() => (withPhoto = !withPhoto)}
						>
							{photo ? 'Remove photo' : 'Add photo'}
						</button>
					</div>
				{/if}

				{#if data.trends.length > 0}
					<div class="mt-3 flex flex-wrap gap-1.5" aria-label="Trending today">
						{#each data.trends as t (t.tag)}
							<button
								type="button"
								class="px-2.5 py-1 rounded-full text-xs border transition {trend?.tag === t.tag
									? 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-transparent'
									: 'border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
								title="Trending: {t.why}"
								onclick={() => addTag(t.tag)}
							>
								{t.tag}
							</button>
						{/each}
					</div>
				{/if}

				<div class="mt-3 pt-3 border-t border-[var(--border-primary)] flex items-center justify-between gap-3">
					<p class="text-xs text-[var(--text-muted)] min-w-0" title={reach.map((r) => `${r.label} ${r.value}`).join(' · ')}>
						Reach about <span class="text-[var(--text-primary)] tabular-nums">{reachTotal}</span>
						· {reach.map((r) => r.label).join(', ')}
					</p>
					<div class="flex items-center gap-3 flex-shrink-0">
						<span class="text-xs tabular-nums {CAPTION_MAX - caption.length < 20 ? 'text-[var(--warning)]' : 'text-[var(--text-muted)]'}">{CAPTION_MAX - caption.length}</span>
						<button type="button" class="text-sm text-[var(--text-muted)] hover:text-[var(--text-primary)]" onclick={() => (open = false)}>Cancel</button>
						<button type="button" class={PRIMARY_BUTTON} disabled={lens.busy() !== null || !caption.trim()} onclick={post}>
							{lens.busy() === 'post' ? 'Posting…' : 'Post'}
						</button>
					</div>
				</div>
			</div>
		{/if}
	</div>
</div>
