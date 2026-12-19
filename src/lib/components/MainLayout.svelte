<script lang="ts">
	import type { User } from '$lib/server/db/schema';
	import { onMount } from 'svelte';
	import { getEncountersCache, setEncountersCache, type EncounterList, type EncounterListItem } from '$lib/stores/encounters';
	import { relationshipLevel } from '$lib/game/people';
	import { getContactsCache, setContactsCache, type ContactList, type ContactListItem } from '$lib/stores/contacts';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { parseSdImage } from '$lib/sdImage';
	import { initSocket } from '$lib/stores/socket';
	import Phone from '$lib/components/game/Phone.svelte';

	interface Props {
		// getUserById strips the hash before anything reaches the client
		user: Omit<User, 'passwordHash'>;
		currentPath: string;
		/** Where the phone peeks up along the bottom edge (Tailwind position classes); without it, it's behind a tab on the right edge. */
		phoneAnchor?: string;
	}

	interface ActivePersonaInfo {
		name: string;
		description: string | null;
		avatarData: string | null;
		personaId: number | null;
	}

	let { user, currentPath, phoneAnchor }: Props = $props();

	// The phone belongs to the game: it's on the pages you play on, not on the
	// library and settings pages around it
	const GAME_PATHS = ['/city', '/scene/', '/phone/', '/markets', '/apps/', '/casino', '/life'];
	let inGame = $derived(GAME_PATHS.some((path) => currentPath.startsWith(path)));

	let sidebarCollapsed = $state(false);
	let topbarCollapsed = $state(false);
	// The sidebar lists the active life's encounters (as Tenants lists the
	// house's scenes): the last list at once, then refetched (see the store).
	let list = $state<EncounterList>(getEncountersCache());
	let encounters = $derived(list.encounters);
	// The Phone view: the life's contacts, latest texts first
	let contactList = $state<ContactList>(getContactsCache());
	let contacts = $derived(contactList.contacts);
	// Texts you haven't read, across the phone (the Phone tab's badge)
	let unread = $derived(contacts.reduce((sum, c) => sum + c.unread, 0));

	// Encounters or Phone. A thread opens on Phone and a scene on Encounters;
	// elsewhere it's whichever you picked last.
	type SidebarView = 'encounters' | 'phone';
	let view = $state<SidebarView>(currentPath.startsWith('/phone/') || currentPath.startsWith('/apps/') ? 'phone' : 'encounters');
	function setView(next: SidebarView) {
		view = next;
		localStorage.setItem('sidebarView', next);
	}

	let activePersona = $state<ActivePersonaInfo | null>(null);
	let searchQuery = $state('');
	let isSearching = $state(false);
	let searchInputRef = $state<HTMLInputElement | null>(null);

	// Who and where: what you'd remember about an encounter you're looking for
	let filtered = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return encounters;
		return encounters.filter(
			(e) => e.characterName.toLowerCase().includes(q) || (e.place ?? '').toLowerCase().includes(q)
		);
	});

	// Who, or where you met them
	let filteredContacts = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return contacts;
		return contacts.filter((c) => c.name.toLowerCase().includes(q) || c.place.toLowerCase().includes(q));
	});

	// Grouped by day, newest first (the list already is), as in Tenants
	let byDay = $derived.by(() => {
		const groups: { day: number | null; items: EncounterListItem[] }[] = [];
		for (const e of filtered) {
			const last = groups.at(-1);
			if (last && last.day === e.day) last.items.push(e);
			else groups.push({ day: e.day, items: [e] });
		}
		return groups;
	});

	function dayHeading(day: number | null): string {
		if (day === null) return 'Earlier';
		return day === list.day ? 'Today' : weekdayLabel(day);
	}

	function startSearch() {
		isSearching = true;
		setTimeout(() => searchInputRef?.focus(), 0);
	}

	function endSearch() {
		if (!searchQuery.trim()) {
			isSearching = false;
		}
	}

	function clearSearch() {
		searchQuery = '';
		isSearching = false;
	}

	onMount(() => {
		// Load sidebar collapsed state from localStorage
		const savedState = localStorage.getItem('sidebarCollapsed');
		if (savedState !== null) {
			sidebarCollapsed = savedState === 'true';
		}
		topbarCollapsed = localStorage.getItem('topbarCollapsed') === 'true';

		if (!currentPath.startsWith('/phone/') && !currentPath.startsWith('/apps/') && !currentPath.startsWith('/scene/')) {
			const saved = localStorage.getItem('sidebarView');
			if (saved === 'encounters' || saved === 'phone') view = saved;
		}

		loadEncounters();
		loadContacts();
		// A thread page says when you've texted, so the latest text shows here
		window.addEventListener('contactsUpdated', loadContacts);
		// Someone texted you out of the blue (the server's user room)
		const socket = initSocket();
		socket?.on('text-received', textReceived);

		// Load active persona
		loadActivePersona();

		// Listen for persona updates
		const handlePersonaUpdate = () => {
			loadActivePersona();
		};
		window.addEventListener('personaUpdated', handlePersonaUpdate);

		return () => {
			window.removeEventListener('personaUpdated', handlePersonaUpdate);
			window.removeEventListener('contactsUpdated', loadContacts);
			socket?.off('text-received', textReceived);
			clearTimeout(toastTimer);
		};
	});

	async function loadActivePersona() {
		try {
			const response = await fetch('/api/personas/active');
			if (response.ok) {
				activePersona = await response.json();
			}
		} catch (error) {
			console.error('Failed to load active persona:', error);
		}
	}

	// Save sidebar state when it changes
	$effect(() => {
		localStorage.setItem('sidebarCollapsed', sidebarCollapsed.toString());
	});
	$effect(() => {
		localStorage.setItem('topbarCollapsed', topbarCollapsed.toString());
	});

	async function loadEncounters() {
		try {
			const response = await fetch('/api/encounters');
			if (!response.ok) return;
			const result = await response.json();
			list = { day: result.day ?? null, encounters: result.encounters ?? [] };
			setEncountersCache(list);
		} catch (error) {
			console.error('Failed to load encounters:', error);
		}
	}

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

	// A text out of the blue while the sidebar is hidden: its badge can't be
	// seen, so the text shows as a toast for a while (click it to open the thread)
	const TOAST_MS = 8000;
	let toast = $state<ContactListItem | null>(null);
	let toastTimer: ReturnType<typeof setTimeout> | undefined;

	async function textReceived(payload: { characterId: number }) {
		await loadContacts();
		if (!sidebarCollapsed || currentPath === `/phone/${payload.characterId}`) return;
		const contact = contacts.find((c) => c.characterId === payload.characterId);
		if (!contact) return;
		toast = contact;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = null), TOAST_MS);
	}

	function dismissToast() {
		clearTimeout(toastTimer);
		toast = null;
	}

	function isActive(path: string): boolean {
		return currentPath === path;
	}

	function toggleSidebar() {
		sidebarCollapsed = !sidebarCollapsed;
	}
</script>

<div class="flex h-screen bg-[var(--bg-primary)]">
	<!-- Left Sidebar -->
	<div
		class="bg-[var(--sidebar-bg)] border-r border-[var(--border-primary)] shadow-lg flex flex-col transition-all duration-300 flex-shrink-0 {sidebarCollapsed
			? 'w-0'
			: 'w-80'} overflow-hidden"
	>
		<!-- Logo/Brand -->
		<div class="p-6 border-b border-[var(--border-primary)]">
			<h1 class="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)]">
				Living Life
			</h1>
		</div>

		<!-- Encounters: everyone you've talked to in this life (Tenants' scene list) -->
		<div class="flex-1 overflow-y-auto">
			<div class="p-5">
				<!-- Encounters | Phone -->
				<div class="flex items-center bg-[var(--bg-secondary)] rounded-lg p-1 border border-[var(--border-primary)] mb-3" role="tablist">
					{#each [{ id: 'encounters', label: 'Encounters' }, { id: 'phone', label: 'Phone' }] as tab (tab.id)}
						<button
							role="tab"
							aria-selected={view === tab.id}
							onclick={() => setView(tab.id as SidebarView)}
							class="flex-1 px-3 py-1.5 rounded text-sm font-medium transition {view === tab.id
								? 'bg-[var(--accent-primary)] text-[var(--on-accent)]'
								: 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
						>
							{tab.label}
							{#if tab.id === 'phone' && unread > 0}
								<span
									class="ml-1 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full text-xs font-bold tabular-nums {view === tab.id
										? 'bg-[var(--on-accent)] text-[var(--accent-primary)]'
										: 'bg-[var(--accent-primary)] text-[var(--on-accent)]'}"
									aria-label="{unread} unread"
								>
									{unread}
								</span>
							{/if}
						</button>
					{/each}
				</div>

				<!-- Header / Search Toggle -->
				<div class="mb-4">
					{#if isSearching}
						<div class="relative">
							<svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--accent-primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
							</svg>
							<input
								bind:this={searchInputRef}
								type="text"
								bind:value={searchQuery}
								onblur={endSearch}
								onkeydown={(e) => e.key === 'Escape' && clearSearch()}
								placeholder="Search by name or place..."
								aria-label={view === 'phone' ? 'Search contacts' : 'Search encounters'}
								class="w-full pl-10 pr-8 py-2 bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/30 rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] focus:border-transparent transition"
							/>
							<button
								onmousedown={(e) => e.preventDefault()}
								onclick={clearSearch}
								class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition"
								aria-label="Clear search"
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
								</svg>
							</button>
						</div>
					{:else}
						<button
							onclick={startSearch}
							class="w-full px-4 py-2 rounded-xl bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/20 hover:bg-[var(--accent-primary)]/20 hover:border-[var(--accent-primary)]/40 transition-all group cursor-pointer"
						>
							<div class="flex items-center justify-between">
								<h2 class="text-xs font-bold text-[var(--accent-primary)] uppercase tracking-wider">
									{view === 'phone' ? `Contacts (${contacts.length})` : `Encounters (${encounters.length})`}
								</h2>
								<svg class="w-4 h-4 text-[var(--accent-primary)] opacity-0 group-hover:opacity-100 transition-opacity" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
								</svg>
							</div>
						</button>
					{/if}
				</div>

				{#if view === 'phone'}
					<!-- The phone's apps: Spark (dating) and Lens (social feed) -->
					{#if contactList.hasLife}
						<div class="grid grid-cols-2 gap-2 mb-4">
							{#each [{ href: '/apps/dating', label: 'Spark', hint: 'Dating' }, { href: '/apps/social', label: 'Lens', hint: 'Feed' }] as app (app.href)}
								<a
									href={app.href}
									aria-current={currentPath === app.href ? 'page' : undefined}
									class="flex flex-col items-center gap-0.5 py-2 rounded-xl bg-[var(--bg-secondary)] border transition {currentPath === app.href
										? 'border-[var(--accent-primary)]/60'
										: 'border-[var(--border-primary)] hover:border-[var(--accent-primary)]/50'}"
								>
									<span class="text-sm font-semibold text-[var(--text-primary)]">{app.label}</span>
									<span class="text-[0.65rem] uppercase tracking-wider text-[var(--text-muted)]">{app.hint}</span>
								</a>
							{/each}
						</div>
					{/if}
					{#if contacts.length === 0}
						<div class="text-center py-12 px-4">
							<div
								class="w-20 h-20 mx-auto mb-4 rounded-full bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-secondary)]/20 flex items-center justify-center shadow-lg"
							>
								<svg class="w-10 h-10 text-[var(--accent-primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<rect x="7" y="2.5" width="10" height="19" rx="2" stroke-width="2" /><path stroke-linecap="round" stroke-width="2" d="M11 18h2" />
								</svg>
							</div>
							{#if contactList.hasLife}
								<p class="text-[var(--text-primary)] font-semibold text-sm mb-1">No numbers yet</p>
								<p class="text-[var(--text-muted)] text-xs">Get to know people around the city, and some may swap numbers with you.</p>
							{:else}
								<p class="text-[var(--text-primary)] font-semibold text-sm mb-1">No life yet</p>
								<p class="text-[var(--text-muted)] text-xs">Start one from Home to begin!</p>
							{/if}
						</div>
					{:else if filteredContacts.length === 0}
						<div class="text-center py-8 px-4">
							<p class="text-[var(--text-secondary)] text-sm mb-1">No matches found</p>
							<p class="text-[var(--text-muted)] text-xs">Try a different search term</p>
						</div>
					{:else}
						<div class="space-y-2">
							{#each filteredContacts as contact (contact.characterId)}
								<!-- Someone who's right here (your encounter) isn't texted: no link -->
								<svelte:element
									this={contact.nearby ? 'div' : 'a'}
									href={contact.nearby ? undefined : `/phone/${contact.characterId}`}
									title={contact.nearby ? `${contact.name} is right here. Talk to them in person.` : undefined}
									aria-current={currentPath === `/phone/${contact.characterId}` ? 'page' : undefined}
									class="group relative flex items-center gap-3 p-3 rounded-2xl bg-[var(--bg-secondary)] border transition-all duration-300 {contact.nearby
										? 'border-[var(--border-primary)] opacity-60'
										: currentPath === `/phone/${contact.characterId}`
											? 'border-[var(--accent-primary)]/60 hover:shadow-lg hover:scale-[1.02]'
											: 'border-[var(--border-primary)] hover:border-[var(--accent-primary)]/50 hover:shadow-lg hover:scale-[1.02]'}"
								>
									<!-- Portrait in a ringed frame, as in Cupid-AI's sidebar -->
									<div class="relative flex-shrink-0">
										<div
											class="absolute inset-0 bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] rounded-xl blur-md opacity-15 group-hover:opacity-30 transition-opacity"
										></div>
										<div class="relative p-0.5 bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] rounded-xl">
											{#if contact.image}
												<img
													src={contact.image}
													alt={contact.name}
													class="w-16 h-20 rounded-lg object-cover border-2 border-[var(--bg-secondary)]"
												/>
											{:else}
												<div
													class="w-16 h-20 rounded-lg border-2 border-[var(--bg-secondary)] flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] text-xl font-bold"
												>
													{contact.name.charAt(0).toUpperCase()}
												</div>
											{/if}
										</div>
									</div>
									<div class="min-w-0 flex-1">
										<div class="flex items-center justify-between gap-2 mb-0.5">
											<h4 class="font-bold text-[var(--text-primary)] truncate">
												{contact.name}
												<!-- How close you are (people.ts) -->
												<span class="ml-1 text-[0.65rem] font-normal uppercase tracking-wider text-[var(--text-muted)]">{relationshipLevel(contact.relationship ?? 0).label}</span>
											</h4>
											{#if contact.lastText?.hour != null}
												<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(contact.lastText.hour).id]}">
													{contact.lastText.day === list.day ? '' : `${weekdayLabel(contact.lastText.day ?? 1).slice(0, 3)} `}{timeLabel(contact.lastText.hour, contact.lastText.minute ?? 0)}
												</span>
											{/if}
										</div>
										<p class="text-xs truncate flex items-center gap-2 {contact.unread > 0
											? 'text-[var(--text-primary)] font-semibold'
											: contact.lastText && !contact.nearby
												? 'text-[var(--text-secondary)]'
												: 'text-[var(--text-muted)]'}">
											<span class="truncate flex-1">
											{#if contact.nearby}
												Here with you
											{:else if contact.lastText}
												{contact.lastText.mine ? 'You: ' : ''}{parseSdImage(contact.lastText.content) ? 'Photo' : contact.lastText.content.split('\n').filter(Boolean).at(-1)}
											{:else}
												{contact.fromApp ? "Matched on" : "Met at"} {contact.place}
											{/if}
											</span>
											{#if contact.unread > 0 && !contact.nearby}
												<span
													class="inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums flex-shrink-0"
													aria-label="{contact.unread} unread"
												>
													{contact.unread}
												</span>
											{/if}
										</p>
									</div>
									<svg
										class="w-5 h-5 flex-shrink-0 text-[var(--text-muted)] opacity-0 transition-all {contact.nearby ? '' : 'group-hover:opacity-100 group-hover:translate-x-1 group-hover:text-[var(--text-primary)]'}"
										fill="none"
										stroke="currentColor"
										viewBox="0 0 24 24"
									>
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
									</svg>
								</svelte:element>
							{/each}
						</div>
					{/if}
				{:else if encounters.length === 0}
					<div class="text-center py-12 px-4">
						<div
							class="w-20 h-20 mx-auto mb-4 rounded-full bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-secondary)]/20 flex items-center justify-center shadow-lg"
						>
							<svg class="w-10 h-10 text-[var(--accent-primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
							</svg>
						</div>
						{#if list.day !== null}
							<p class="text-[var(--text-primary)] font-semibold text-sm mb-1">No encounters yet</p>
							<p class="text-[var(--text-muted)] text-xs">Go out into the city and talk to someone.</p>
						{:else}
							<p class="text-[var(--text-primary)] font-semibold text-sm mb-1">No life yet</p>
							<p class="text-[var(--text-muted)] text-xs">Start one from Home to begin!</p>
						{/if}
					</div>
				{:else if filtered.length === 0}
					<div class="text-center py-8 px-4">
						<svg class="w-12 h-12 mx-auto mb-3 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
						</svg>
						<p class="text-[var(--text-secondary)] text-sm mb-1">No matches found</p>
						<p class="text-[var(--text-muted)] text-xs">Try a different search term</p>
					</div>
				{:else}
					{#each byDay as group, i (i)}
						<section class="mb-5">
							<h3 class="text-xs uppercase tracking-[0.15em] mb-2 px-1">
								<span class="text-[var(--text-secondary)]">{dayHeading(group.day)}</span>
								{#if group.day !== null}<span class="text-[var(--text-muted)]"> · Day {group.day}</span>{/if}
							</h3>

							<div class="space-y-2">
								{#each group.items as encounter (encounter.conversationId)}
									<a
										href="/scene/{encounter.conversationId}"
										aria-current={currentPath === `/scene/${encounter.conversationId}` ? 'page' : undefined}
										class="group relative block p-3 rounded-2xl bg-[var(--bg-secondary)] border transition-all duration-300 hover:shadow-lg {currentPath ===
										`/scene/${encounter.conversationId}`
											? 'border-[var(--accent-primary)]/60'
											: 'border-[var(--border-primary)] hover:border-[var(--accent-primary)]/50'}"
									>
										<div class="flex items-center justify-between gap-2 mb-0.5">
											<div class="flex items-center gap-1.5 min-w-0">
												<h4 class="font-bold text-[var(--text-primary)] truncate">{encounter.characterName}</h4>
												{#if encounter.gotNumber}
													<svg class="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-secondary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-label="Got their number here"><title>Got their number here</title><rect x="7" y="2.5" width="10" height="19" rx="2" stroke-width="2" /><path stroke-linecap="round" stroke-width="2" d="M11 18h2" /></svg>
												{/if}
											</div>
											{#if encounter.hour !== null}
												<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(encounter.hour).id]}">
													{timeLabel(encounter.hour, encounter.minute ?? 0)}
												</span>
											{/if}
										</div>
										<p class="text-xs text-[var(--text-secondary)] truncate">
											{encounter.place ?? 'Somewhere in the city'}{#if encounter.isLive}{' · '}<span class="text-[var(--text-primary)] font-medium">Still talking</span>{/if}
										</p>
										{#if encounter.summary}
											<p class="text-xs text-[var(--text-muted)] truncate mt-0.5">{encounter.summary}</p>
										{/if}
									</a>
								{/each}
							</div>
						</section>
					{/each}
				{/if}
			</div>
		</div>

		<!-- User Profile at Bottom -->
		<div class="border-t border-[var(--border-primary)] p-4 bg-[var(--bg-secondary)]">
			<div class="flex items-center gap-1 p-3 rounded-2xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)]">
				<a href="/profile" class="flex items-center gap-3 flex-1 min-w-0 hover:opacity-80 transition">
					<div class="relative">
						<div
							class="absolute inset-0 bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] rounded-full blur-sm opacity-50"
						></div>
						{#if activePersona?.avatarData}
							<img
								src={activePersona.avatarData}
								alt={activePersona.name}
								class="relative w-10 h-10 rounded-full object-cover shadow-md"
							/>
						{:else if (user.avatarThumbnail || user.avatarData) && !activePersona?.personaId}
							<img
								src={user.avatarThumbnail || user.avatarData}
								alt={user.displayName}
								class="relative w-10 h-10 rounded-full object-cover shadow-md"
							/>
						{:else}
							<div
								class="relative w-10 h-10 rounded-full bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] flex items-center justify-center text-[var(--on-accent)] font-bold shadow-md"
							>
								{(activePersona?.name || user.displayName).charAt(0).toUpperCase()}
							</div>
						{/if}
					</div>
					<div class="flex-1 min-w-0">
						<h3 class="font-bold text-[var(--text-primary)] truncate text-sm">{activePersona?.name || user.displayName}</h3>
						<p class="text-xs text-[var(--text-muted)] truncate">{activePersona?.personaId ? 'Persona' : user.username}</p>
					</div>
				</a>
				<a
					href="/image-settings"
					class="p-2 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-secondary)] rounded-lg transition"
					title="Image Generation Settings"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
						/>
					</svg>
				</a>
				<a
					href="/settings"
					class="p-2 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-secondary)] rounded-lg transition"
					title="LLM Settings"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z"
						/>
					</svg>
				</a>
				<a
					href="/general-settings"
					class="p-2 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-secondary)] rounded-lg transition"
					title="General Settings"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
						/>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
						/>
					</svg>
				</a>
			</div>
		</div>
	</div>

	<!-- Sidebar Toggle Button -->
	<button
		onclick={toggleSidebar}
		class="fixed left-{sidebarCollapsed
			? '0'
			: '[312px]'} top-1/2 -translate-y-1/2 z-50 bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-[var(--text-secondary)] p-2 rounded-r-lg shadow-md hover:bg-[var(--bg-tertiary)] transition"
		title={sidebarCollapsed ? (unread > 0 ? `Show encounters (${unread} unread texts)` : 'Show encounters') : 'Hide encounters'}
	>
		{#if sidebarCollapsed && unread > 0}
			<span
				class="absolute -top-2.5 -right-2.5 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-[var(--accent-primary)] text-[var(--on-accent)] text-xs font-bold tabular-nums border-2 border-[var(--bg-secondary)] box-content"
				aria-label="{unread} unread"
			>
				{unread}
			</span>
		{/if}
		<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			{#if sidebarCollapsed}
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
			{:else}
				<path
					stroke-linecap="round"
					stroke-linejoin="round"
					stroke-width="2"
					d="M15 19l-7-7 7-7"
				/>
			{/if}
		</svg>
	</button>

	<!-- A new text while the sidebar is hidden (its badge would go unseen) -->
	{#if toast && sidebarCollapsed}
		<div
			class="fixed top-4 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] flex items-center gap-3 p-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-primary)] shadow-lg animate-slide-up"
			role="status"
		>
			<a href="/phone/{toast.characterId}" onclick={dismissToast} class="flex items-center gap-3 min-w-0 flex-1">
				{#if toast.image}
					<img src={toast.image} alt={toast.name} class="w-10 h-12 rounded-lg object-cover flex-shrink-0" />
				{:else}
					<div class="w-10 h-12 rounded-lg flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-bold flex-shrink-0">
						{toast.name.charAt(0).toUpperCase()}
					</div>
				{/if}
				<div class="min-w-0">
					<p class="text-sm font-bold text-[var(--text-primary)] truncate">{toast.name} texted you</p>
					{#if toast.lastText && !toast.lastText.mine}
						<p class="text-xs text-[var(--text-secondary)] truncate">
							{parseSdImage(toast.lastText.content) ? 'Photo' : toast.lastText.content.split('\n').filter(Boolean).at(-1)}
						</p>
					{/if}
				</div>
			</a>
			<button
				onclick={dismissToast}
				class="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] transition flex-shrink-0"
				aria-label="Dismiss"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>
	{/if}

	{#if inGame}
		<Phone anchor={phoneAnchor} />
	{/if}

	<!-- Main Content Area -->
	<div class="flex-1 flex flex-col">
		<!-- Top Navigation Bar: collapses to nothing (the grid row animates from
		     its content's height to 0, which plain height can't) -->
		<div
			class="grid transition-all duration-300 flex-shrink-0 {topbarCollapsed
				? 'grid-rows-[0fr]'
				: 'grid-rows-[1fr]'}"
		>
		<div class="min-h-0 overflow-hidden">
		<div class="bg-[var(--bg-secondary)] border-b border-[var(--border-primary)] px-6 py-4 shadow-sm">
			<div class="flex items-center justify-between">
				<!-- Left: Nav Buttons -->
				<div class="flex items-center gap-2">
						<a
							href="/"
							class="px-4 py-2 rounded-lg font-medium transition {isActive('/')
								? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
								: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'}"
						>
							<div class="flex items-center gap-2">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
									/>
								</svg>
								Home
							</div>
						</a>

						<a
							href="/library"
							class="px-4 py-2 rounded-lg font-medium transition {isActive('/library')
								? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
								: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'}"
						>
							<div class="flex items-center gap-2">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
									/>
								</svg>
								Library
							</div>
						</a>

						<a
							href="/prompts"
							class="px-4 py-2 rounded-lg font-medium transition {isActive('/prompts')
								? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
								: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'}"
						>
							<div class="flex items-center gap-2">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
									/>
								</svg>
								Prompts
							</div>
						</a>

						<a
							href="/tags"
							class="px-4 py-2 rounded-lg font-medium transition {isActive('/tags')
								? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
								: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'}"
						>
							<div class="flex items-center gap-2">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"
									/>
								</svg>
								Tags
							</div>
						</a>

						<a
							href="/lorebooks"
							class="px-4 py-2 rounded-lg font-medium transition {isActive('/lorebooks')
								? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)]'
								: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'}"
						>
							<div class="flex items-center gap-2">
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path
										stroke-linecap="round"
										stroke-linejoin="round"
										stroke-width="2"
										d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
									/>
								</svg>
								Lorebooks
							</div>
						</a>
				</div>

				<!-- Right: User Menu -->
				<div class="flex items-center gap-3">
					<form method="POST" action="/api/auth/logout">
						<button
							type="submit"
							class="p-2 text-[var(--text-muted)] hover:text-[var(--error)] hover:bg-[var(--bg-tertiary)] rounded-lg transition"
							title="Logout"
						>
							<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
								/>
							</svg>
						</button>
					</form>
				</div>
			</div>
		</div>
		</div>
		</div>

		<!-- Top Bar Toggle Button: hangs under the bar's edge (at the top when hidden),
		     as the sidebar's hangs off its side -->
		<div class="relative h-0 z-50">
			<button
				onclick={() => (topbarCollapsed = !topbarCollapsed)}
				class="absolute left-1/2 -translate-x-1/2 top-0 bg-[var(--bg-secondary)] border border-t-0 border-[var(--border-primary)] text-[var(--text-secondary)] px-2 py-0.5 rounded-b-lg shadow-md hover:bg-[var(--bg-tertiary)] transition"
				title={topbarCollapsed ? 'Show top bar' : 'Hide top bar'}
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					{#if topbarCollapsed}
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
					{:else}
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 15l7-7 7 7" />
					{/if}
				</svg>
			</button>
		</div>

		<!-- Page Content -->
		<div class="flex-1 overflow-hidden">
			<slot />
		</div>
	</div>
</div>
