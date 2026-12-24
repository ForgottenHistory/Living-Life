<script lang="ts">
	import type { PageData } from '../../../routes/apps/dating/$types';
	import { invalidateAll } from '$app/navigation';
	import { browser } from '$app/environment';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from '$lib/components/game/buttons';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { durationLabel, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { DATING_APP_NAME } from '$lib/game/apps';
	import {
		AD_EVERY,
		INTRO_DISCOUNT,
		SPARK_PACKS,
		SPARK_PLANS,
		SPARK_TIERS,
		firstPayment,
		planPrice,
		sparkTier,
		type SparkTier
	} from '$lib/game/spark';

	/**
	 * Spark, the dating app, with everything real ones do for your money:
	 * Discover (one profile at a time: Rewind, Pass, Super Like, Like; a daily
	 * like limit and ads on the free plan), Likes You (blurred unless you pay),
	 * Matches, and Premium (plans that renew by themselves, Super Likes and
	 * Boosts). Nothing here takes time.
	 */
	let {
		data,
		embedded = false
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app). */
		data: Omit<PageData, 'user'>;
		/** Inside the phone: no page header, just the content. */
		embedded?: boolean;
	} = $props();

	type Tab = 'discover' | 'likes' | 'matches' | 'premium';
	let tab = $state<Tab>('discover');

	let game = $derived(data.game);
	let status = $derived(data.status);
	let tier = $derived(sparkTier(status.tier));
	let profile = $derived(data.profiles[0] ?? null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<{ text: string; characterId: number | null } | null>(null);
	let planWeeks = $state<number>(1);
	let confirmCancel = $state(false);

	// The free plan's ad: every AD_EVERY swipes, until dismissed (remembered per life)
	let adSeen = $derived(browser ? Number(localStorage.getItem(`sparkAdSeen:${game.id}`) ?? 0) : 0);
	let showAd = $derived(tier.ads && status.swipes > 0 && status.swipes % AD_EVERY === 0 && adSeen !== status.swipes);
	const ADS = [
		{ title: 'See who likes you', body: 'Stop guessing. Spark Gold shows you everyone who already swiped right.' },
		{ title: 'Never run out of swipes', body: 'Spark Plus: unlimited swipes, Rewind, and no more of these.' },
		{ title: 'Be seen first', body: 'Spark Platinum puts your likes at the top of their stack.' }
	];
	let ad = $derived(ADS[Math.floor(status.swipes / AD_EVERY) % ADS.length]);

	function dismissAd() {
		adSeen = status.swipes;
		localStorage.setItem(`sparkAdSeen:${game.id}`, String(status.swipes));
	}

	let outOfSwipes = $derived(status.swipesLeft === 0);

	async function post(path: string, body?: object) {
		if (busy) return null;
		busy = true;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/games/${game.id}/dating/${path}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			const result = await res.json().catch(() => ({}));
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
			busy = false;
		}
	}

	async function swipe(characterId: number, like: boolean, superLike = false) {
		const result = await post('swipe', { characterId, like, superLike });
		if (!result) return;
		if (result.matched) {
			notice = {
				text: result.likedYou
					? `It's a match! ${result.name} had already liked you.`
					: `It's a match! You and ${result.name} liked each other.`,
				characterId
			};
			window.dispatchEvent(new CustomEvent('contactsUpdated'));
		} else if (like) {
			notice = { text: `You ${superLike ? 'super liked' : 'liked'} ${result.name}. No match this time.`, characterId: null };
		}
	}

	function swipeCard(like: boolean, superLike = false) {
		if (!profile || busy || showAd || (outOfSwipes && !superLike)) return;
		swipe(profile.characterId, like, superLike);
	}

	async function rewind() {
		if (!tier.rewind) {
			upsell('Rewind comes with Spark Plus.');
			return;
		}
		const result = await post('rewind');
		if (result) notice = { text: 'Rewound. They\'re back.', characterId: null };
	}

	async function boost() {
		if (status.boosts === 0) {
			upsell('Out of Boosts. Buy one below, or get one a week with Spark Gold.');
			return;
		}
		const result = await post('boost');
		if (result) {
			notice = {
				text: `Boosted! ${result.seenBy} people in your area are seeing you first. ${result.newLikes} new ${result.newLikes === 1 ? 'like' : 'likes'} so far.`,
				characterId: null
			};
		}
	}

	async function subscribe(t: SparkTier) {
		const result = await post('subscribe', { tier: t.id, weeks: planWeeks });
		if (result) notice = { text: `Welcome to ${t.name}. Paid ${formatMoney(result.paid)}.`, characterId: null };
	}

	async function setAutoRenew(on: boolean) {
		const result = await post('auto-renew', { on });
		if (result) {
			confirmCancel = false;
			notice = { text: on ? `${tier.name} renews by itself again.` : `Cancelled. ${tier.name} runs until it ends.`, characterId: null };
		}
	}

	async function buy(packId: string) {
		const pack = SPARK_PACKS.find((p) => p.id === packId)!;
		const result = await post('buy', { packId });
		if (result) notice = { text: `Bought ${packLabel(pack)}.`, characterId: null };
	}

	function upsell(text: string) {
		notice = { text, characterId: null };
		tab = 'premium';
	}

	function packLabel(pack: (typeof SPARK_PACKS)[number]): string {
		const noun = pack.kind === 'boost' ? 'Boost' : 'Super Like';
		return `${pack.count} ${noun}${pack.count === 1 ? '' : 's'}`;
	}

	function when(day: number): string {
		return `${weekdayLabel(day)} (day ${day})`;
	}

	function onKey(e: KeyboardEvent) {
		if (tab !== 'discover') return;
		if ((e.target as HTMLElement)?.closest('input, textarea')) return;
		if (e.key === 'ArrowLeft') swipeCard(false);
		if (e.key === 'ArrowRight') swipeCard(true);
		if (e.key === 'ArrowUp') swipeCard(true, true);
	}

	const TABS: { id: Tab; label: string }[] = [
		{ id: 'discover', label: 'Discover' },
		{ id: 'likes', label: 'Likes You' },
		{ id: 'matches', label: 'Matches' },
		{ id: 'premium', label: 'Premium' }
	];
	const CHIP = 'px-3 py-1.5 rounded-full text-sm font-medium border transition';
	const CHIP_ON = 'bg-[var(--accent-primary)] text-[var(--on-accent)] border-[var(--accent-primary)]';
	const CHIP_OFF = 'bg-[var(--bg-tertiary)] text-[var(--text-secondary)] border-[var(--border-primary)] hover:text-[var(--text-primary)]';
	const ROUND = 'w-12 h-12 rounded-full flex items-center justify-center border transition disabled:opacity-40 disabled:cursor-not-allowed';
</script>

<svelte:window onkeydown={onKey} />

{#snippet star(cls: string)}
	<svg class={cls} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
		<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
	</svg>
{/snippet}

{#snippet bolt(cls: string)}
	<svg class={cls} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>
{/snippet}

{#snippet content()}
	<div class="@container">
		<div class="max-w-3xl mx-auto">
			<!-- Tabs -->
			<div class="flex flex-wrap items-center gap-2 mb-5" role="tablist">
				{#each TABS as t (t.id)}
					<button role="tab" aria-selected={tab === t.id} class="{CHIP} {tab === t.id ? CHIP_ON : CHIP_OFF}" onclick={() => (tab = t.id)}>
						{t.label}
						{#if t.id === 'likes' && status.likesYouCount > 0}
							<span class="ml-1 tabular-nums">{status.likesYouCount}</span>
						{:else if t.id === 'matches' && data.matches.length > 0}
							<span class="ml-1 tabular-nums">{data.matches.length}</span>
						{/if}
					</button>
				{/each}
				<span class="ml-auto text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">{tier.name}</span>
			</div>

			{#if notice}
				<div class="mb-5 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm flex items-center justify-between gap-4" role="status">
					<span>{notice.text}</span>
					{#if notice.characterId !== null}
						<a href="/phone/{notice.characterId}" class={PRIMARY_BUTTON}>Text them</a>
					{/if}
				</div>
			{/if}
			{#if error}
				<div class="mb-5 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
			{/if}

			{#if tab === 'discover'}
				<!-- What you have left -->
				<div class="max-w-md mx-auto mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[var(--text-secondary)]">
					<span class="tabular-nums">
						{#if status.swipesLeft === null}
							Unlimited swipes
						{:else}
							{status.swipesLeft} of {tier.dailySwipes} swipes left today
						{/if}
					</span>
					<span class="flex items-center gap-1 tabular-nums" title="Super Likes">{@render star('w-4 h-4')} {status.superLikesLeft}</span>
					{#if status.boostMinutesLeft > 0}
						<span class="flex items-center gap-1 text-[var(--text-primary)]">{@render bolt('w-4 h-4')} Boosted · {durationLabel(status.boostMinutesLeft)} left</span>
					{:else}
						<button class="flex items-center gap-1 hover:text-[var(--text-primary)] transition disabled:opacity-50" disabled={busy} onclick={boost}>
							{@render bolt('w-4 h-4')} Boost ({status.boosts})
						</button>
					{/if}
				</div>

				{#if status.likesYouCount > 0 && !tier.likesYou}
					<button
						class="max-w-md w-full mx-auto mb-4 flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] hover:border-[var(--accent-primary)]/50 transition text-left"
						onclick={() => (tab = 'likes')}
					>
						<span class="text-sm text-[var(--text-primary)]">
							<strong class="tabular-nums">{status.likesYouCount}</strong>
							{status.likesYouCount === 1 ? 'person likes' : 'people like'} you
						</span>
						<span class="text-xs text-[var(--text-muted)]">See who with Gold →</span>
					</button>
				{/if}

				{#if showAd}
					<div class="max-w-md mx-auto rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] p-6 text-center animate-slide-up">
						<p class="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">Sponsored</p>
						<p class="mt-3 text-2xl font-bold text-[var(--text-primary)]">{ad.title}</p>
						<p class="mt-2 text-sm text-[var(--text-secondary)]">{ad.body}</p>
						<div class="mt-6 flex flex-col gap-2">
							<button class={PRIMARY_BUTTON} onclick={() => { dismissAd(); tab = 'premium'; }}>Upgrade now</button>
							<button class="text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] py-1" onclick={dismissAd}>No thanks</button>
						</div>
					</div>
				{:else if profile && outOfSwipes}
					<div class="max-w-md mx-auto rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] p-6 text-center">
						<p class="text-2xl font-bold text-[var(--text-primary)]">You're out of swipes</p>
						<p class="mt-2 text-sm text-[var(--text-secondary)]">
							More in {durationLabel(status.swipesResetIn)}. Or don't wait: Spark Plus means you never run out.
						</p>
						<button class="{PRIMARY_BUTTON} mt-5 w-full" onclick={() => (tab = 'premium')}>
							{#if !status.introUsed}
								Get Plus · {Math.round(INTRO_DISCOUNT * 100)}% off your first week
							{:else}
								Get Spark Plus
							{/if}
						</button>
						{#if status.superLikesLeft > 0}
							<p class="mt-4 text-xs text-[var(--text-muted)]">
								You still have {status.superLikesLeft} Super {status.superLikesLeft === 1 ? 'Like' : 'Likes'}:
								<button class="underline hover:text-[var(--text-secondary)]" disabled={busy} onclick={() => swipeCard(true, true)}>
									Super Like {profile.name}
								</button>
							</p>
						{/if}
					</div>
				{:else if profile}
					{#key profile.characterId}
						<div class="max-w-md mx-auto rounded-2xl overflow-hidden border border-[var(--border-primary)] bg-[var(--bg-secondary)] shadow-lg animate-slide-up">
							<div class="relative aspect-[3/4] bg-[var(--bg-tertiary)]">
								{#if profile.image}
									<img src={profile.image} alt={profile.name} class="absolute inset-0 w-full h-full object-cover" />
								{:else}
									<div class="absolute inset-0 flex items-center justify-center text-6xl font-bold text-[var(--text-muted)]">
										{profile.name.charAt(0).toUpperCase()}
									</div>
								{/if}
								{#if profile.likesYou}
									<span class="absolute top-3 left-3 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent-primary)] text-[var(--on-accent)]">Likes you</span>
								{/if}
								<div class="absolute inset-x-0 bottom-0 p-5 pt-16 bg-gradient-to-t from-[var(--bg-primary)] via-[var(--bg-primary)]/70 to-transparent">
									<h2 class="text-3xl font-bold text-[var(--text-primary)]">{profile.name}</h2>
								</div>
							</div>
							<div class="p-5">
								<p class="text-sm text-[var(--text-secondary)] whitespace-pre-line">{profile.bio || 'No bio yet.'}</p>
							</div>
							<div class="flex items-center justify-center gap-3 p-5 pt-0">
								<button
									class="{ROUND} bg-[var(--bg-tertiary)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
									disabled={busy || (tier.rewind && !status.lastWasPass)}
									onclick={rewind}
									aria-label="Rewind your last pass"
									title={tier.rewind ? 'Rewind your last pass' : 'Rewind (Spark Plus)'}
								>
									<svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
										<path stroke-linecap="round" stroke-linejoin="round" d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
									</svg>
								</button>
								<button class="{SECONDARY_BUTTON} flex-1" disabled={busy} onclick={() => swipeCard(false)} aria-label="Pass (left arrow)">Pass</button>
								<button
									class="{ROUND} bg-[var(--bg-tertiary)] border-[var(--border-primary)] text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
									disabled={busy || status.superLikesLeft === 0}
									onclick={() => swipeCard(true, true)}
									aria-label="Super Like (up arrow)"
									title="Super Like ({status.superLikesLeft} left)"
								>
									{@render star('w-5 h-5')}
								</button>
								<button class="{PRIMARY_BUTTON} flex-1" disabled={busy} onclick={() => swipeCard(true)} aria-label="Like (right arrow)">Like</button>
							</div>
						</div>
					{/key}
					<p class="mt-3 text-center text-xs text-[var(--text-muted)]">
						{data.profiles.length - 1} more in your area · ← pass · ↑ super like · like →
					</p>
				{:else}
					<div class="max-w-md mx-auto text-center py-16 px-6 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
						<p class="text-[var(--text-primary)] font-semibold mb-1">You've seen everyone</p>
						<p class="text-sm text-[var(--text-muted)]">
							Nobody new in your area. Import more characters in the Library, or go and meet people the old way.
						</p>
					</div>
				{/if}
			{:else if tab === 'likes'}
				<div class="flex items-center justify-between gap-3 mb-4 p-3 rounded-xl border border-[var(--border-primary)]">
					<div>
						<p class="text-sm font-medium text-[var(--text-primary)]">Notify me about new likes</p>
						<p class="text-xs text-[var(--text-muted)]">Off, they still show up here.</p>
					</div>
					<button
						type="button"
						role="switch"
						aria-checked={!status.likesMuted}
						aria-label="Notify me about new likes"
						disabled={busy}
						onclick={() => post('mute-likes', { muted: !status.likesMuted })}
						class="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors {status.likesMuted ? 'bg-[var(--bg-tertiary)]' : 'bg-[var(--accent-primary)]'}"
					>
						<span
							class="inline-block h-4 w-4 transform rounded-full transition-transform {status.likesMuted ? 'translate-x-1 bg-[var(--text-primary)]' : 'translate-x-6 bg-[var(--on-accent)]'}"
						></span>
					</button>
				</div>
				{#if status.likesYouCount === 0}
					<p class="text-sm text-[var(--text-muted)]">
						Nobody yet. Likes come in over time; a Boost shows you to everyone at once.
					</p>
				{:else if tier.likesYou}
					<p class="mb-4 text-sm text-[var(--text-secondary)]">They already swiped right. Like them back and it's a match.</p>
					<div class="grid grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-4 gap-3">
						{#each data.likesYou.people as person (person.characterId)}
							<div class="rounded-xl overflow-hidden border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
								<div class="relative aspect-[3/4] bg-[var(--bg-tertiary)]">
									{#if person.image}
										<img src={person.image} alt={person.name} class="absolute inset-0 w-full h-full object-cover" />
									{:else}
										<div class="absolute inset-0 flex items-center justify-center text-4xl font-bold text-[var(--text-muted)]">{person.name.charAt(0).toUpperCase()}</div>
									{/if}
									<div class="absolute inset-x-0 bottom-0 p-3 pt-10 bg-gradient-to-t from-[var(--bg-primary)] to-transparent">
										<p class="font-semibold text-[var(--text-primary)] truncate">{person.name}</p>
									</div>
								</div>
								<div class="flex gap-2 p-2">
									<button class="{SECONDARY_BUTTON} flex-1 !px-2 text-sm" disabled={busy} onclick={() => swipe(person.characterId, false)}>Pass</button>
									<button class="{PRIMARY_BUTTON} flex-1 !px-2 text-sm" disabled={busy} onclick={() => swipe(person.characterId, true)}>Like</button>
								</div>
							</div>
						{/each}
					</div>
				{:else}
					<p class="mb-4 text-sm text-[var(--text-secondary)]">
						<strong class="text-[var(--text-primary)] tabular-nums">{status.likesYouCount}</strong>
						{status.likesYouCount === 1 ? 'person has' : 'people have'} already liked you. Find them in Discover, or see them all right now.
					</p>
					<div class="grid grid-cols-2 @lg:grid-cols-3 @3xl:grid-cols-4 gap-3">
						{#each Array.from({ length: Math.min(status.likesYouCount, 6) }, (_, i) => i) as i (i)}
							<div class="relative aspect-[3/4] rounded-xl overflow-hidden border border-[var(--border-primary)] bg-gradient-to-br from-[var(--bg-tertiary)] to-[var(--bg-secondary)]">
								<div class="absolute inset-0 backdrop-blur-xl flex items-center justify-center text-4xl font-bold text-[var(--text-muted)]">?</div>
							</div>
						{/each}
					</div>
					<button class="{PRIMARY_BUTTON} mt-5 w-full" onclick={() => (tab = 'premium')}>See who likes you with Spark Gold</button>
				{/if}
			{:else if tab === 'matches'}
				{#if data.matches.length === 0}
					<p class="text-sm text-[var(--text-muted)]">No matches yet. Better clothes, a nicer place, charisma and a career help.</p>
				{:else}
					<div class="space-y-2">
						{#each data.matches as match (match.characterId)}
							<a
								href="/phone/{match.characterId}"
								class="flex items-center gap-3 p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--accent-primary)]/50 transition"
							>
								{#if match.image}
									<img src={match.image} alt={match.name} class="w-10 h-12 rounded-lg object-cover" />
								{:else}
									<div class="w-10 h-12 rounded-lg bg-[var(--bg-tertiary)] flex items-center justify-center font-bold text-[var(--text-primary)]">
										{match.name.charAt(0).toUpperCase()}
									</div>
								{/if}
								<div class="min-w-0">
									<p class="font-semibold text-[var(--text-primary)] truncate">{match.name}</p>
									<p class="text-xs text-[var(--text-muted)]">
										Matched {match.day === game.day ? 'today' : weekdayLabel(match.day)}
										<span class={PHASE_TEXT[phaseAt(match.hour).id]}>{timeLabel(match.hour, match.minute)}</span>
									</p>
								</div>
							</a>
						{/each}
					</div>
					<p class="mt-3 text-xs text-[var(--text-muted)]">Text them, then Plan a meetup in the thread for a first date.</p>
				{/if}
			{:else}
				<!-- Premium -->
				<div class="flex items-center justify-between text-sm text-[var(--text-secondary)]">
					<span>Cash <span class="text-[var(--text-primary)] tabular-nums">{formatMoney(game.money)}</span></span>
				</div>

				{#if tier.id !== 'free' && status.renewDay !== null}
					<div class="mt-4 p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
						<p class="font-semibold text-[var(--text-primary)]">{tier.name}</p>
						<p class="mt-1 text-sm text-[var(--text-secondary)]">
							{#if status.autoRenew}
								Renews {when(status.renewDay)} for {formatMoney(planPrice(tier, status.planWeeks))}{status.planWeeks > 1 ? ` (${status.planWeeks} weeks)` : ''}.
							{:else}
								Cancelled. Ends {when(status.renewDay)}.
							{/if}
						</p>
						{#if !status.autoRenew}
							<button class="{SECONDARY_BUTTON} mt-3" disabled={busy} onclick={() => setAutoRenew(true)}>Turn auto-renew back on</button>
						{:else if confirmCancel}
							<div class="mt-3 p-3 rounded-lg bg-[var(--bg-tertiary)] text-sm text-[var(--text-secondary)]">
								<p class="text-[var(--text-primary)] font-medium">Are you sure?</p>
								<p class="mt-1">
									You'll lose {tier.perks.filter((p) => !p.startsWith('Everything')).join(', ').toLowerCase()}{status.likesYouCount > 0 && tier.likesYou
										? `, and the ${status.likesYouCount} ${status.likesYouCount === 1 ? 'person who likes' : 'people who like'} you go back behind the blur`
										: ''}.
								</p>
								<div class="mt-3 flex flex-wrap gap-2">
									<button class={PRIMARY_BUTTON} onclick={() => (confirmCancel = false)}>Keep {tier.name}</button>
									<button class={SECONDARY_BUTTON} disabled={busy} onclick={() => setAutoRenew(false)}>Cancel anyway</button>
								</div>
							</div>
						{:else}
							<button class="mt-3 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] underline" onclick={() => (confirmCancel = true)}>
								Cancel subscription
							</button>
						{/if}
					</div>
				{/if}

				<div class="mt-5 flex items-center gap-2">
					{#each SPARK_PLANS as plan (plan.weeks)}
						<button class="{CHIP} {planWeeks === plan.weeks ? CHIP_ON : CHIP_OFF}" onclick={() => (planWeeks = plan.weeks)}>
							{plan.weeks === 1 ? '1 week' : `${plan.weeks} weeks`}
							{#if plan.discount > 0}<span class="ml-1">· save {Math.round(plan.discount * 100)}%</span>{/if}
						</button>
					{/each}
				</div>
				{#if !status.introUsed}
					<p class="mt-2 text-xs text-[var(--text-secondary)]">New member offer: {Math.round(INTRO_DISCOUNT * 100)}% off your first payment.</p>
				{/if}

				<div class="mt-4 grid gap-3 @xl:grid-cols-3">
					{#each SPARK_TIERS as t (t.id)}
						{@const current = tier.id === t.id && status.planWeeks === planWeeks}
						{@const price = planPrice(t, planWeeks)}
						{@const first = firstPayment(t, planWeeks, status.introUsed)}
						<div class="flex flex-col p-4 rounded-xl border bg-[var(--bg-secondary)] {tier.id === t.id ? 'border-[var(--accent-primary)]' : 'border-[var(--border-primary)]'}">
							<p class="font-semibold text-[var(--text-primary)]">{t.name}</p>
							<p class="mt-1 text-2xl font-bold text-[var(--text-primary)] tabular-nums">
								{formatMoney(Math.round((price / planWeeks) * 100) / 100)}<span class="text-sm font-normal text-[var(--text-muted)]">&nbsp;/ week</span>
							</p>
							{#if first < price || planWeeks > 1}
								<p class="text-xs text-[var(--text-muted)] tabular-nums">
									{#if first < price}
										{formatMoney(first)} today, then {formatMoney(price)}
									{:else}
										{formatMoney(price)}
									{/if}
									{planWeeks === 1 ? 'a week' : `every ${planWeeks} weeks`}
								</p>
							{/if}
							<ul class="mt-3 space-y-1 text-sm text-[var(--text-secondary)] flex-1">
								{#each t.perks as perk (perk)}
									<li>✓ {perk}</li>
								{/each}
							</ul>
							<button
								class="{current ? SECONDARY_BUTTON : PRIMARY_BUTTON} mt-4"
								disabled={busy || current || game.money < first}
								onclick={() => subscribe(t)}
							>
								{#if current}
									Your plan
								{:else if tier.id !== 'free'}
									Switch · {formatMoney(first)}
								{:else}
									Get it · {formatMoney(first)}
								{/if}
							</button>
						</div>
					{/each}
				</div>
				<p class="mt-2 text-xs text-[var(--text-muted)]">
					Plans renew by themselves until cancelled. Switching starts a new period today, with no refund for the days left.
				</p>

				<h3 class="{SECTION_HEADING} mt-4">Super Likes & Boosts</h3>
				<p class="mt-1 text-xs text-[var(--text-muted)]">
					A Super Like tells them you're keen. A Boost puts you first in everyone's stack for an hour.
				</p>
				<div class="mt-3 grid grid-cols-2 @lg:grid-cols-3 gap-2">
					{#each SPARK_PACKS as pack (pack.id)}
						<button
							class="flex items-center justify-between gap-2 p-3 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] hover:border-[var(--accent-primary)]/50 transition text-left disabled:opacity-50"
							disabled={busy || game.money < pack.price}
							onclick={() => buy(pack.id)}
						>
							<span class="flex items-center gap-2 text-sm text-[var(--text-primary)]">
								{#if pack.kind === 'boost'}{@render bolt('w-4 h-4')}{:else}{@render star('w-4 h-4')}{/if}
								{packLabel(pack)}
							</span>
							<span class="text-sm text-[var(--text-secondary)] tabular-nums">{formatMoney(pack.price)}</span>
						</button>
					{/each}
				</div>
				<p class="mt-3 text-xs text-[var(--text-muted)] tabular-nums">
					You have {status.superLikesLeft} Super {status.superLikesLeft === 1 ? 'Like' : 'Likes'} and {status.boosts}
					{status.boosts === 1 ? 'Boost' : 'Boosts'}.
				</p>
			{/if}
		</div>
	</div>
{/snippet}

{#if embedded}
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title={DATING_APP_NAME} subtitle="People in the city you haven't met yet · nothing here takes time" clock={game} money={game.money} />

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
