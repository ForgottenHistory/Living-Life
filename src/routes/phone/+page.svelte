<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';

	let { data }: { data: PageData } = $props();
</script>

<MainLayout user={data.user} currentPath="/phone">
	<div class="h-full overflow-y-auto bg-[var(--bg-primary)]">
		<div class="max-w-3xl mx-auto px-8 py-8">
			<div class="flex items-center gap-4 mb-6">
				<a
					href="/city"
					aria-label="Back to the city"
					class="p-3 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] transition flex-shrink-0"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
					</svg>
				</a>
				<div>
					<h1 class="text-2xl font-bold text-[var(--text-primary)] leading-tight">Phone</h1>
					<p class="text-sm text-[var(--text-muted)]">
						{data.contacts.length}
						{data.contacts.length === 1 ? 'contact' : 'contacts'}
					</p>
				</div>
			</div>

			{#if data.contacts.length === 0}
				<div class="text-center py-16 px-6 bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-primary)]">
					<p class="text-[var(--text-primary)] font-medium mb-1">No numbers yet</p>
					<p class="text-sm text-[var(--text-muted)]">
						Get to know the people you run into around the city, and some may swap numbers with you.
					</p>
				</div>
			{:else}
				<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
					{#each data.contacts as contact (contact.characterId)}
						<div class="flex items-center gap-4 px-4 py-3 border-b border-[var(--border-primary)] last:border-b-0">
							{#if contact.image}
								<img src={contact.image} alt={contact.name} class="w-12 h-12 rounded-full object-cover flex-shrink-0" />
							{:else}
								<div
									class="w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] font-semibold"
								>
									{contact.name.charAt(0).toUpperCase()}
								</div>
							{/if}
							<div class="min-w-0 flex-1">
								<p class="font-semibold text-[var(--text-primary)] truncate">{contact.name}</p>
								<p class="text-xs text-[var(--text-muted)] truncate">
									Swapped numbers {weekdayLabel(contact.day)} (day {contact.day}),
									<span class="tabular-nums {PHASE_TEXT[phaseAt(contact.hour).id]}">{timeLabel(contact.hour, contact.minute)}</span>,
									{contact.place}
								</p>
							</div>
							<a
								href="/phone/{contact.characterId}"
								class="px-4 py-2 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-lg text-sm font-medium hover:opacity-90 transition flex-shrink-0"
							>
								Text
							</a>
							{#if contact.conversationId !== null}
								<a
									href="/scene/{contact.conversationId}"
									class="text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition flex-shrink-0"
								>
									Read the conversation →
								</a>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	</div>
</MainLayout>
