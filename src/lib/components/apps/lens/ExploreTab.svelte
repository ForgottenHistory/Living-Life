<script lang="ts">
	import AccountRow from './AccountRow.svelte';
	import { TREND_REACH } from '$lib/game/lens';
	import { CARD, HEADING, INPUT, countLabel, getLens, type LensData } from './shared';

	/**
	 * Explore: search the people the app knows, what the city is posting about
	 * today (a trending tag in your post adds reach), accounts to follow (a
	 * fresh few each day) and a grid of recent photos.
	 */
	let { data }: { data: LensData } = $props();

	const lens = getLens();
	let query = $state('');

	let results = $derived.by(() => {
		const q = query.trim().toLowerCase().replace(/^@/, '');
		if (!q) return [];
		return data.accounts.filter((a) => a.name.toLowerCase().includes(q) || a.handle.toLowerCase().includes(q));
	});
	let suggested = $derived(data.suggested.map((id) => lens.account(id)).filter((a) => a !== undefined));
	let photos = $derived(data.posts.filter((p) => p.photo !== null));
</script>

<div class="space-y-7">
	<div>
		<input bind:value={query} type="search" placeholder="Search people" aria-label="Search people" class={INPUT} />
		{#if query.trim()}
			<div class="{CARD} mt-3 divide-y divide-[var(--border-primary)]">
				{#each results as account (account.characterId)}
					<AccountRow {account} />
				{:else}
					<p class="px-4 py-3 text-sm text-[var(--text-muted)]">Nobody by that name you know of yet. Try the suggestions below.</p>
				{/each}
			</div>
		{/if}
	</div>

	<section>
		<h3 class={HEADING}>Trending in {data.game.cityName}</h3>
		<div class="{CARD} divide-y divide-[var(--border-primary)]">
			{#each data.trends as trend, i (trend.tag)}
				<button type="button" class="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => lens.openTag(trend.tag)}>
					<span class="w-5 text-sm text-[var(--text-muted)] tabular-nums">{i + 1}</span>
					<span class="min-w-0 flex-1">
						<span class="block text-sm font-semibold text-[var(--text-primary)] truncate">{trend.tag}</span>
						<span class="block text-xs text-[var(--text-muted)] truncate">{trend.why} · {countLabel(trend.posts)} posts</span>
					</span>
				</button>
			{/each}
		</div>
		<p class="mt-2 text-xs text-[var(--text-muted)]">Use one in a post today for +{TREND_REACH} reach.</p>
	</section>

	<section>
		<h3 class={HEADING}>Suggested for you</h3>
		{#if suggested.length === 0}
			<p class="text-sm text-[var(--text-muted)]">Nobody new to suggest. Import more characters into your library and they'll turn up here.</p>
		{:else}
			<div class="{CARD} divide-y divide-[var(--border-primary)]">
				{#each suggested as account (account.characterId)}
					<AccountRow {account} line={account.bio} />
				{/each}
			</div>
			<p class="mt-2 text-xs text-[var(--text-muted)]">New faces every day. Follow someone and their posts show in your feed; if they follow you back, you can message them.</p>
		{/if}
	</section>

	{#if photos.length > 0}
		<section>
			<h3 class={HEADING}>Recent photos</h3>
			<div class="grid grid-cols-3 gap-0.5 rounded-xl overflow-hidden">
				{#each photos as post (post.id)}
					<button type="button" class="relative aspect-square bg-[var(--bg-tertiary)] group" onclick={() => lens.openPost(post.id)} aria-label="{post.name}'s photo at {post.place}">
						<img src={post.photo} alt="" class="w-full h-full object-cover group-hover:opacity-80 transition" loading="lazy" />
					</button>
				{/each}
			</div>
		</section>
	{/if}
</div>
