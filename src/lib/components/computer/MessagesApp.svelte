<script lang="ts">
	import { onMount } from 'svelte';
	import TextThread from '$lib/components/apps/TextThread.svelte';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { relationshipLevel } from '$lib/game/people';
	import { parseSdImage } from '$lib/sdImage';
	import { getContactsCache, setContactsCache, type ContactList } from '$lib/stores/contacts';
	import { PHASE_TEXT } from '$lib/components/game/tones';

	/**
	 * Messages on the big screen: the phone's Messages app laid out like a
	 * desktop chat client, everyone in your phone on the left and the open
	 * thread on the right. Same contacts and threads as the phone.
	 */
	let { day }: { day: number } = $props();

	let contactList = $state<ContactList>(getContactsCache());
	let contacts = $derived(contactList.contacts);
	let threadId = $state<number | null>(null);
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let thread = $state<any>(null);
	let problem = $state<string | null>(null);

	async function loadContacts() {
		try {
			const response = await fetch('/api/contacts');
			if (!response.ok) return;
			const result = await response.json();
			contactList = { hasLife: result.hasLife ?? false, contacts: result.contacts ?? [] };
			setContactsCache(contactList);
		} catch (error) {
			console.error('Failed to load contacts:', error);
		}
	}

	async function openThread(characterId: number) {
		threadId = characterId;
		thread = null;
		problem = null;
		try {
			const response = await fetch(`/api/phone-app/thread/${characterId}`);
			const result = await response.json().catch(() => ({}));
			if (threadId !== characterId) return;
			if (!response.ok) {
				problem = result.error ?? 'Failed to load the thread';
				return;
			}
			thread = result;
			loadContacts();
		} catch {
			if (threadId === characterId) problem = 'Failed to load the thread';
		}
	}

	onMount(() => {
		loadContacts();
		window.addEventListener('contactsUpdated', loadContacts);
		return () => window.removeEventListener('contactsUpdated', loadContacts);
	});
</script>

<div class="h-full flex">
	<aside class="w-72 flex-shrink-0 border-r border-[var(--border-primary)] flex flex-col bg-[var(--bg-secondary)]">
		<p class="px-4 py-3 text-xs uppercase tracking-[0.15em] text-[var(--text-muted)] border-b border-[var(--border-primary)]">
			Contacts · {contacts.length}
		</p>
		<div class="flex-1 min-h-0 overflow-y-auto">
			{#each contacts as contact (contact.characterId)}
				<button
					type="button"
					disabled={contact.nearby}
					onclick={() => openThread(contact.characterId)}
					title={contact.nearby ? `${contact.name} is right here. Talk to them in person.` : undefined}
					class="w-full text-left flex items-center gap-3 px-3 py-2.5 border-b border-[var(--border-primary)] transition {contact.nearby
						? 'opacity-60'
						: contact.characterId === threadId
							? 'bg-[var(--bg-tertiary)]'
							: 'hover:bg-[var(--bg-tertiary)]/60'}"
				>
					{#if contact.image}
						<img src={contact.image} alt="" class="w-10 h-10 rounded-full object-cover object-top flex-shrink-0" />
					{:else}
						<span class="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-bold flex-shrink-0">
							{contact.name.charAt(0).toUpperCase()}
						</span>
					{/if}
					<span class="min-w-0 flex-1">
						<span class="flex items-baseline justify-between gap-2">
							<span class="text-sm font-semibold text-[var(--text-primary)] truncate">
								{contact.name}
								<span class="ml-1 text-[0.65rem] font-normal uppercase tracking-wider text-[var(--text-muted)]">{relationshipLevel(contact.relationship ?? 0).label}</span>
							</span>
							{#if contact.lastText?.hour != null}
								<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(contact.lastText.hour).id]}">
									{contact.lastText.day === day ? '' : `${weekdayLabel(contact.lastText.day ?? 1).slice(0, 3)} `}{timeLabel(contact.lastText.hour, contact.lastText.minute ?? 0)}
								</span>
							{/if}
						</span>
						<span class="block text-xs truncate mt-0.5 {contact.unread > 0 && !contact.nearby ? 'text-[var(--text-primary)] font-semibold' : 'text-[var(--text-muted)]'}">
							{#if contact.nearby}
								Here with you
							{:else if contact.lastText}
								{contact.lastText.mine ? 'You: ' : ''}{parseSdImage(contact.lastText.content) ? 'Photo' : contact.lastText.content.split('\n').filter(Boolean).at(-1)}
							{:else}
								{contact.met}
							{/if}
						</span>
					</span>
					{#if contact.unread > 0 && !contact.nearby}
						<span
							class="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums flex-shrink-0"
							aria-label="{contact.unread} unread"
						>
							{contact.unread}
						</span>
					{/if}
				</button>
			{:else}
				<p class="text-sm text-[var(--text-muted)] text-center px-6 py-10">No numbers yet. Get to know people around the city, and some may swap numbers with you.</p>
			{/each}
		</div>
	</aside>

	<div class="flex-1 min-w-0 flex flex-col">
		{#if threadId === null}
			<div class="flex-1 flex items-center justify-center text-sm text-[var(--text-muted)]">Pick someone to text.</div>
		{:else if problem}
			<div class="flex-1 flex items-center justify-center text-sm text-[var(--error)]" role="alert">{problem}</div>
		{:else if !thread}
			<div class="flex-1 flex justify-center py-10" role="status" aria-label="Loading">
				<div class="w-6 h-6 border-2 border-[var(--text-primary)] border-t-transparent rounded-full animate-spin"></div>
			</div>
		{:else}
			<div class="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-primary)] flex-shrink-0">
				{#if thread.character.image}
					<img src={thread.character.image} alt="" class="w-9 h-9 rounded-full object-cover object-top" />
				{/if}
				<h3 class="text-base font-semibold text-[var(--text-primary)] truncate">{thread.character.name}</h3>
			</div>
			<div class="flex-1 min-h-0">
				{#key thread.conversationId}
					<TextThread
						data={thread}
						embedded
						onRemoved={() => {
							threadId = null;
							thread = null;
							loadContacts();
						}}
					/>
				{/key}
			</div>
		{/if}
	</div>
</div>
