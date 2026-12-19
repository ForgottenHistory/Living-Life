<script lang="ts">
	import { formatMoney } from '$lib/game/money';
	import { DATING_APP_NAME, SOCIAL_APP_NAME, influencerTier, nextInfluencerTier } from '$lib/game/apps';

	/**
	 * The phone's apps on the city page's side column, as Investments shows
	 * the markets: your Spark matches and your Lens following, each a way in.
	 */
	let { followers, matches, postsToday }: { followers: number; matches: number; postsToday: number } = $props();

	let tier = $derived(influencerTier(followers));
	let next = $derived(nextInfluencerTier(followers));
</script>

<section>
	<h2 class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">Apps</h2>
	<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
		<a href="/apps/social" class="flex items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--bg-tertiary)] transition">
			<div class="min-w-0">
				<p class="text-sm text-[var(--text-primary)]">{SOCIAL_APP_NAME}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5">
					{#if tier}{tier.label} · {formatMoney(tier.weekly)} a week{:else if next}{next.followers.toLocaleString('en-US')} followers to earn{/if}
					{#if postsToday > 0} · {postsToday} new {postsToday === 1 ? 'post' : 'posts'} today{/if}
				</p>
			</div>
			<div class="flex items-center gap-3">
				<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums">{followers.toLocaleString('en-US')}</p>
				<span class="text-xs text-[var(--text-muted)]">Feed ›</span>
			</div>
		</a>
		<a href="/apps/dating" class="flex items-center justify-between gap-4 px-4 py-3 border-t border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] transition">
			<div class="min-w-0">
				<p class="text-sm text-[var(--text-primary)]">{DATING_APP_NAME}</p>
				<p class="text-xs text-[var(--text-muted)] mt-0.5">{matches === 0 ? 'No matches yet' : `${matches} ${matches === 1 ? 'match' : 'matches'}`}</p>
			</div>
			<span class="text-xs text-[var(--text-muted)]">Swipe ›</span>
		</a>
	</div>
</section>
