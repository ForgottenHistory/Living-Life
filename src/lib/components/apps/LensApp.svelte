<script lang="ts">
	import type { PageData } from '../../../routes/apps/social/$types';
	import { invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from '$lib/components/game/buttons';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { getLocation } from '$lib/game/city';
	import { formatMoney } from '$lib/game/money';
	import { CAPTION_MAX, SOCIAL_APP_NAME, influencerTier, nextInfluencerTier, postReach } from '$lib/game/apps';

	/**
	 * Lens, the social feed: your contacts' posts and yours, newest first, in
	 * game time. Like and comment on theirs; post your own from where you are
	 * for followers. Nothing here takes time.
	 */
	let {
		data,
		embedded = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: Omit<PageData, 'user'>;
		/** Inside the phone: no page header, just the figure and the content. */
		embedded?: boolean;
	} = $props();

	let game = $derived(data.game);
	let tier = $derived(influencerTier(game.followers));
	let next = $derived(nextInfluencerTier(game.followers));
	let reach = $derived(postReach(game));
	let caption = $state('');
	let comments = $state<Record<number, string>>({});
	let busy = $state<string | null>(null);
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);

	function when(day: number, hour: number, minute: number): string {
		return `${day === game.day ? 'Today' : day === game.day - 1 ? 'Yesterday' : weekdayLabel(day)} ${timeLabel(hour, minute)}`;
	}

	async function call(what: string, path: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
		busy = what;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/games/${game.id}/social/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const result = await res.json();
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return null;
			}
			await invalidateAll();
			return result;
		} catch {
			error = 'Could not reach the server';
			return null;
		} finally {
			busy = null;
		}
	}

	async function post() {
		const result = await call('post', 'post', { caption });
		if (!result) return;
		caption = '';
		notice = `Posted. ${result.likes} likes, ${result.gained} new followers.`;
	}

	async function comment(postId: number) {
		const result = await call(`comment:${postId}`, 'comment', { postId, text: comments[postId] ?? '' });
		if (result) comments[postId] = '';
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

{#snippet content()}
	<div class="@container">
			<div class="max-w-2xl mx-auto">
				{#if notice}
					<div class="mb-6 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm">{notice}</div>
				{/if}
				{#if error}
					<div class="mb-6 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm">{error}</div>
				{/if}

				<!-- Your post, from where you are -->
				<div class="p-5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] mb-8">
					<p class="text-sm text-[var(--text-secondary)] mb-2">Post from <span class="text-[var(--text-primary)]">{getLocation(game.locationId).name}</span></p>
					<textarea
						bind:value={caption}
						maxlength={CAPTION_MAX}
						rows="2"
						placeholder="What are you up to?"
						aria-label="Caption"
						class="w-full px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm placeholder-[var(--text-muted)] resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
					></textarea>
					<div class="flex items-center justify-between gap-3 mt-2">
						<p class="text-xs text-[var(--text-muted)]">
							Reach: {reach.map((r) => `${r.label} ${r.value}`).join(' · ')}
						</p>
						<button class={PRIMARY_BUTTON} disabled={busy !== null || !caption.trim()} onclick={post}>
							{busy === 'post' ? 'Posting…' : 'Post'}
						</button>
					</div>
				</div>

				<h2 class={SECTION_HEADING}>Feed</h2>
				{#if data.posts.length === 0}
					<p class="mt-3 text-sm text-[var(--text-muted)]">
						Nothing yet. People in your phone post as the day goes on; get some numbers, or post something yourself.
					</p>
				{/if}
				<div class="mt-3 space-y-4">
					{#each data.posts as p (p.id)}
						<article class="p-5 rounded-xl border bg-[var(--bg-secondary)] {p.characterId === null ? 'border-[var(--accent-primary)]/40' : 'border-[var(--border-primary)]'}">
							<header class="flex items-center gap-3">
								{#if p.characterId === null}
									<div class="w-10 h-10 rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] flex items-center justify-center font-bold">
										{(p.name ?? 'You').charAt(0).toUpperCase()}
									</div>
								{:else if p.image}
									<img src={p.image} alt={p.name} class="w-10 h-10 rounded-full object-cover" />
								{:else}
									<div class="w-10 h-10 rounded-full bg-[var(--bg-tertiary)] text-[var(--text-primary)] flex items-center justify-center font-bold">
										{(p.name ?? '?').charAt(0).toUpperCase()}
									</div>
								{/if}
								<div class="min-w-0 flex-1">
									<p class="font-semibold text-[var(--text-primary)] truncate">
										{#if p.characterId === null}{p.name} <span class="text-xs font-normal text-[var(--text-muted)]">(you)</span>
										{:else}<a href="/phone/{p.characterId}" class="hover:underline underline-offset-2">{p.name}</a>{/if}
									</p>
									<p class="text-xs text-[var(--text-muted)]">
										<span class={PHASE_TEXT[phaseAt(p.hour).id]}>{when(p.day, p.hour, p.minute)}</span> · {p.place}
									</p>
								</div>
							</header>

							<p class="mt-3 text-[var(--text-primary)] whitespace-pre-line">{p.content}</p>

							<div class="mt-3 flex items-center gap-4 text-sm text-[var(--text-muted)] tabular-nums">
								{#if p.characterId === null}
									<span>♥ {p.likes}</span>
									{#if p.followersGained > 0}<span class="text-[var(--success)]">+{p.followersGained} followers</span>{/if}
								{:else}
									<button
										class="hover:text-[var(--text-primary)] transition {p.liked ? 'text-[var(--text-primary)]' : ''}"
										disabled={busy !== null}
										aria-pressed={p.liked}
										onclick={() => call(`like:${p.id}`, 'like', { postId: p.id })}
									>
										{p.liked ? '♥' : '♡'} {p.likes + (p.liked ? 1 : 0)}
									</button>
								{/if}
								<span>{p.comments.length} {p.comments.length === 1 ? 'comment' : 'comments'}</span>
							</div>

							{#if p.comments.length > 0}
								<div class="mt-3 space-y-1.5 border-t border-[var(--border-primary)] pt-3">
									{#each p.comments as c (c.id)}
										<p class="text-sm">
											<span class="font-semibold text-[var(--text-primary)]">{c.name ?? data.userName}</span>
											<span class="text-[var(--text-secondary)]">{c.content}</span>
											<span class="text-xs text-[var(--text-muted)] tabular-nums">{timeLabel(c.hour, c.minute)}</span>
										</p>
									{/each}
								</div>
							{/if}

							{#if p.characterId !== null}
								<form class="mt-3 flex gap-2" onsubmit={(e) => { e.preventDefault(); comment(p.id); }}>
									<input
										type="text"
										maxlength={CAPTION_MAX}
										value={comments[p.id] ?? ''}
										oninput={(e) => (comments[p.id] = (e.currentTarget as HTMLInputElement).value)}
										placeholder="Add a comment…"
										aria-label="Comment on {p.name}'s post"
										class="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-primary)] text-sm placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
									/>
									<button type="submit" class={SECONDARY_BUTTON} disabled={busy !== null || !(comments[p.id] ?? '').trim()}>
										{busy === `comment:${p.id}` ? 'Sending…' : 'Comment'}
									</button>
								</form>
							{/if}
						</article>
					{/each}
				</div>
			</div>
	</div>
{/snippet}

{#if embedded}
	<div class="mb-5 text-center">{@render figure()}</div>
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title={SOCIAL_APP_NAME} subtitle="What everyone's up to · posting takes no time" clock={game} money={game.money}>
			{@render figure()}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
