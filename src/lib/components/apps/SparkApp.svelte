<script lang="ts">
	import type { PageData } from '../../../routes/apps/dating/$types';
	import { invalidateAll } from '$app/navigation';
	import MoneyHeader from '$lib/components/game/MoneyHeader.svelte';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON, SECTION_HEADING } from '$lib/components/game/buttons';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { DATING_APP_NAME, MATCH_BASE_CHANCE, matchChance, matchFactors } from '$lib/game/apps';

	/**
	 * Spark, the dating app: one profile at a time (portrait, name, bio), Pass
	 * or Like. A like may match, and a match is in your phone to text; plan a
	 * meetup from the thread for the first date. Swiping takes no time.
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
	let profile = $derived(data.profiles[0] ?? null);
	let chance = $derived(matchChance(game));
	let factors = $derived(matchFactors(game));
	let busy = $state(false);
	let error = $state<string | null>(null);
	let notice = $state<{ text: string; characterId: number | null } | null>(null);

	const percent = (n: number) => `${Math.round(n * 100)}%`;

	async function swipe(like: boolean) {
		if (!profile || busy) return;
		busy = true;
		error = null;
		notice = null;
		try {
			const res = await fetch(`/api/games/${game.id}/dating/swipe`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ characterId: profile.characterId, like })
			});
			const result = await res.json();
			if (!res.ok) {
				error = result.error ?? 'Something went wrong';
				return;
			}
			if (result.matched) {
				notice = { text: `It's a match! You and ${result.name} liked each other.`, characterId: profile.characterId };
				window.dispatchEvent(new CustomEvent('contactsUpdated'));
			} else if (like) {
				notice = { text: `You liked ${result.name}. No match this time.`, characterId: null };
			}
			await invalidateAll();
		} catch {
			error = 'Could not reach the server';
		} finally {
			busy = false;
		}
	}

	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement)?.closest('input, textarea')) return;
		if (e.key === 'ArrowLeft') swipe(false);
		if (e.key === 'ArrowRight') swipe(true);
	}
</script>

<svelte:window onkeydown={onKey} />

{#snippet figure()}
			<div title={factors.length ? factors.map((f) => `${f.label} +${percent(f.value)}`).join(' · ') : 'Better clothes, a better home, charisma and a career help'}>
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Match chance</p>
				<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums">{percent(chance)}</p>
			</div>
{/snippet}

{#snippet content()}
	<div class="@container">
			<div class="max-w-5xl mx-auto grid gap-8 @3xl:grid-cols-[minmax(0,1fr)_18rem]">
				<div>
					{#if notice}
						<div class="mb-6 p-4 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm flex items-center justify-between gap-4">
							<span>{notice.text}</span>
							{#if notice.characterId !== null}
								<a href="/phone/{notice.characterId}" class={PRIMARY_BUTTON}>Text them</a>
							{/if}
						</div>
					{/if}
					{#if error}
						<div class="mb-6 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm">{error}</div>
					{/if}

					{#if profile}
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
									<div class="absolute inset-x-0 bottom-0 p-5 pt-16 bg-gradient-to-t from-[var(--bg-primary)] via-[var(--bg-primary)]/70 to-transparent">
										<h2 class="text-3xl font-bold text-[var(--text-primary)]">{profile.name}</h2>
									</div>
								</div>
								<div class="p-5">
									<p class="text-sm text-[var(--text-secondary)] whitespace-pre-line">{profile.bio || 'No bio yet.'}</p>
								</div>
								<div class="flex items-center justify-center gap-4 p-5 pt-0">
									<button class="{SECONDARY_BUTTON} flex-1" disabled={busy} onclick={() => swipe(false)} aria-label="Pass (left arrow)">Pass</button>
									<button class="{PRIMARY_BUTTON} flex-1" disabled={busy} onclick={() => swipe(true)} aria-label="Like (right arrow)">Like</button>
								</div>
							</div>
						{/key}
						<p class="mt-3 text-center text-xs text-[var(--text-muted)]">
							{data.profiles.length - 1} more in your area · ← pass · like →
						</p>
					{:else}
						<div class="max-w-md mx-auto text-center py-16 px-6 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)]">
							<p class="text-[var(--text-primary)] font-semibold mb-1">You've seen everyone</p>
							<p class="text-sm text-[var(--text-muted)]">
								Nobody new in your area. Import more characters in the Library, or go and meet people the old way.
							</p>
						</div>
					{/if}
				</div>

				<aside>
					<h3 class={SECTION_HEADING}>Matches ({data.matches.length})</h3>
					{#if data.matches.length === 0}
						<p class="mt-3 text-sm text-[var(--text-muted)]">
							No matches yet. Starting odds are {percent(MATCH_BASE_CHANCE)}; better clothes, a nicer place, charisma and a career raise them.
						</p>
					{:else}
						<div class="mt-3 space-y-2">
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
				</aside>
			</div>
	</div>
{/snippet}

{#if embedded}
	<div class="mb-5 text-center">{@render figure()}</div>
	{@render content()}
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<MoneyHeader title={DATING_APP_NAME} subtitle="People in the city you haven't met yet · swiping takes no time" clock={game} money={game.money}>
			{@render figure()}
		</MoneyHeader>

		<div class="flex-1 min-h-0 overflow-y-auto p-6">
			{@render content()}
		</div>
	</div>
{/if}
