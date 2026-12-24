<script lang="ts">
	import type { PageData } from './$types';
	import type { Character } from '$lib/server/db/schema';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import CharacterProfile from '$lib/components/CharacterProfile.svelte';
	import { BIO_PREFETCH } from '$lib/game/apps';
	import { onMount, tick } from 'svelte';

	let { data }: { data: PageData } = $props();

	type LibraryCard = Pick<Character, 'id' | 'name' | 'description' | 'imageData' | 'thumbnailData'>;

	let characters = $state<LibraryCard[]>([]);
	let loading = $state(true);
	let stats = $state({ total: 0, presets: 0 });
	let selectedCharacter = $state<Character | null>(null);
	let hoveredCharacterId = $state<number | null>(null);
	let deletingCharacterId = $state<number | null>(null);
	let searchQuery = $state('');
	let viewMode = $state<'grid' | 'compact'>('grid');
	let sortOrder = $state<'newest' | 'oldest' | 'random'>('newest');
	let shuffleSeed = 1; // one shuffle holds while you page through it
	let currentPage = $state(1);
	let matching = $state(0); // how many characters the search finds, on all pages
	let listTop = $state<HTMLElement | null>(null);

	const pageSize = $derived(viewMode === 'compact' ? 50 : 24);
	const totalPages = $derived(Math.max(1, Math.ceil(matching / pageSize)));
	// First, last, and the ones around the current page; null is a gap
	const pageButtons = $derived.by(() => {
		const buttons: (number | null)[] = [];
		for (let page = 1; page <= totalPages; page++) {
			if (page === 1 || page === totalPages || Math.abs(page - currentPage) <= 1) buttons.push(page);
			else if (buttons.at(-1) !== null) buttons.push(null);
		}
		return buttons;
	});

	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	// The latest request, so a slow older answer can't replace a newer one
	let loadRequest = 0;

	function handleSearchInput() {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => {
			currentPage = 1;
			loadCharacters();
		}, 300);
	}

	function clearSearch() {
		clearTimeout(searchTimer);
		searchQuery = '';
		currentPage = 1;
		loadCharacters();
	}

	function setViewMode(mode: 'grid' | 'compact') {
		if (viewMode === mode) return;
		viewMode = mode;
		currentPage = 1;
		loadCharacters();
	}

	function handleSortChange() {
		if (sortOrder === 'random') shuffleSeed = 1 + Math.floor(Math.random() * 2147483646);
		currentPage = 1;
		loadCharacters();
	}

	// The buttons under the list go back up to its top; the ones above it stay put,
	// so they can be clicked again
	async function goToPage(page: number, scrollToTop = true) {
		currentPage = page;
		await loadCharacters();
		if (!scrollToTop) return;
		await tick();
		listTop?.scrollIntoView({ block: 'start' });
	}

	onMount(() => {
		loadCharacters();
		loadPresetCount();
		loadMissingBios();
		return () => {
			clearTimeout(searchTimer);
			leftPage = true;
		};
	});

	// Characters without a Spark and Lens bio yet
	let missingBios = $state<number[]>([]);
	let bioProgress = $state<{ done: number; total: number } | null>(null);
	let leftPage = false;

	async function loadMissingBios() {
		try {
			const response = await fetch('/api/characters/bios');
			const result = await response.json();
			if (!response.ok) throw new Error(result.error);
			missingBios = result.missing;
		} catch (error) {
			console.error('Failed to look up missing bios:', error);
		}
	}

	async function writeMissingBios() {
		const queue = [...missingBios];
		const errors: string[] = [];
		bioProgress = { done: 0, total: queue.length };

		async function work() {
			while (queue.length > 0 && !leftPage) {
				const characterId = queue.shift();
				try {
					const response = await fetch(`/api/characters/${characterId}/bio?save=1`, { method: 'POST' });
					const result = await response.json();
					if (!response.ok) throw new Error(result.error);
				} catch (error) {
					errors.push(error instanceof Error ? error.message : String(error));
				}
				if (bioProgress) bioProgress.done++;
			}
		}
		await Promise.all(Array.from({ length: BIO_PREFETCH }, work));

		if (leftPage) return;
		await loadMissingBios();
		bioProgress = null;
		if (errors.length > 0) alert(`${errors.length} bio(s) couldn't be written.\n\n${errors[0]}`);
	}

	async function loadPresetCount() {
		try {
			const response = await fetch('/api/llm-presets');
			const result = await response.json();
			stats.presets = result.presets?.length || 0;
		} catch (error) {
			console.error('Failed to load presets:', error);
		}
	}

	async function loadCharacters() {
		const request = ++loadRequest;
		loading = true;
		try {
			const params = new URLSearchParams({
				offset: String((currentPage - 1) * pageSize),
				limit: String(pageSize),
				sort: sortOrder
			});
			if (sortOrder === 'random') params.set('seed', String(shuffleSeed));
			if (searchQuery.trim()) params.set('search', searchQuery.trim());
			if (viewMode === 'compact') params.set('thumbnails', '1');

			const response = await fetch(`/api/characters?${params}`);
			const result = await response.json();
			if (!response.ok) throw new Error(result.error);
			if (request !== loadRequest) return;

			stats.total = result.total;
			matching = result.matching;
			// Deleting the last one on the last page leaves that page empty
			if (currentPage > totalPages) {
				currentPage = totalPages;
				await loadCharacters();
				return;
			}
			characters = result.characters;
		} catch (error) {
			console.error('Failed to load characters:', error);
		} finally {
			if (request === loadRequest) loading = false;
		}
	}

	// The list only holds what a card shows; the profile needs the whole character
	async function openProfile(characterId: number) {
		try {
			const response = await fetch(`/api/characters/${characterId}`);
			const result = await response.json();
			if (!response.ok) throw new Error(result.error);
			selectedCharacter = result.character;
		} catch (error) {
			console.error('Failed to load character:', error);
			alert('Failed to load character');
		}
	}

	async function handleUpload(event: Event) {
		const input = event.target as HTMLInputElement;
		const files = input.files;

		if (!files || files.length === 0) return;

		const formData = new FormData();
		for (let i = 0; i < files.length; i++) {
			formData.append('files', files[i]);
		}

		try {
			const response = await fetch('/api/characters/upload', {
				method: 'POST',
				body: formData
			});

			const result = await response.json();

			if (response.ok) {
				alert(
					`Successfully imported ${result.success.length} character(s)` +
						(result.failed.length > 0
							? `\n\nFailed: ${result.failed.length}`
							: '')
				);
				currentPage = 1;
				loadCharacters();
				loadMissingBios();
				window.dispatchEvent(new CustomEvent('characterUpdated'));
			} else {
				alert(result.error || 'Upload failed');
			}
		} catch (error) {
			alert('Upload failed: ' + error);
		}

		// Reset input
		input.value = '';
	}

	async function handleDelete(characterId: number, characterName: string, event: Event) {
		event.stopPropagation();

		if (!confirm(`Delete ${characterName}?`)) return;

		deletingCharacterId = characterId;
		try {
			const response = await fetch(`/api/characters/${characterId}`, {
				method: 'DELETE'
			});

			if (response.ok) {
				loadCharacters();
				loadMissingBios();
				window.dispatchEvent(new CustomEvent('characterUpdated'));
			} else {
				alert('Failed to delete character');
			}
		} catch (error) {
			alert('Failed to delete character');
		} finally {
			deletingCharacterId = null;
		}
	}
</script>

<svelte:head>
	<title>Library | Living Life</title>
</svelte:head>

{#snippet pageStep(label: string, page: number, icon: string, scrollToTop = true)}
	<button
		onclick={() => goToPage(page, scrollToTop)}
		disabled={page < 1 || page > totalPages}
		aria-label={label}
		class="h-10 px-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] disabled:opacity-50 disabled:cursor-not-allowed transition"
	>
		<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={icon} />
		</svg>
	</button>
{/snippet}

<MainLayout user={data.user} currentPath="/library">
	<div class="h-full overflow-y-auto bg-[var(--bg-primary)]">
		<div class="max-w-7xl mx-auto px-8 py-8">
			<!-- Stats -->
			<div class="grid grid-cols-2 gap-4 mb-8">
				<div class="bg-[var(--bg-secondary)] rounded-xl p-6 shadow-md border border-[var(--border-primary)]">
					<div class="text-3xl font-bold text-[var(--accent-primary)] mb-1">{stats.total}</div>
					<div class="text-[var(--text-secondary)]">Total Characters</div>
				</div>
				<div class="bg-[var(--bg-secondary)] rounded-xl p-6 shadow-md border border-[var(--border-primary)]">
					<div class="text-3xl font-bold text-[var(--accent-secondary)] mb-1">{stats.presets}</div>
					<div class="text-[var(--text-secondary)]">LLM Presets</div>
				</div>
			</div>

			<!-- Upload Section -->
			<div class="mb-8">
				<h2 class="text-xl font-semibold text-[var(--text-primary)] mb-4">Add Characters</h2>

				<div class="bg-[var(--bg-secondary)] rounded-xl p-6 shadow-md border border-[var(--border-primary)]">
					<h3 class="text-lg font-semibold text-[var(--text-primary)] mb-3">Import Character Cards</h3>
					<p class="text-sm text-[var(--text-secondary)] mb-4">
						Upload PNG character cards (v2 format). You can upload multiple files at once.
					</p>

					<label
						class="block w-full p-8 border-2 border-dashed border-[var(--border-secondary)] rounded-lg hover:border-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10 transition cursor-pointer text-center"
					>
						<svg
							class="w-12 h-12 mx-auto mb-4 text-[var(--text-muted)]"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
							/>
						</svg>
						<p class="text-[var(--text-primary)] font-medium mb-1">Click to upload or drag and drop</p>
						<p class="text-sm text-[var(--text-muted)]">PNG character cards</p>
						<input
							type="file"
							accept=".png"
							multiple
							class="hidden"
							onchange={handleUpload}
						/>
					</label>
				</div>
			</div>

			<!-- Characters Grid -->
			<div bind:this={listTop} class="flex flex-wrap items-center gap-4 mb-4 scroll-mt-4">
				<h2 class="text-xl font-semibold text-[var(--text-primary)]">
					Your Characters ({stats.total})
				</h2>

				<!-- Search -->
				<div class="relative flex-1 min-w-48 max-w-md">
					<svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
					</svg>
					<input
						type="text"
						bind:value={searchQuery}
						oninput={handleSearchInput}
						onkeydown={(e) => e.key === 'Escape' && clearSearch()}
						placeholder="Search characters..."
						aria-label="Search characters"
						class="w-full pl-10 pr-8 py-2 bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-xl text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] focus:border-transparent transition"
					/>
					{#if searchQuery}
						<button
							onclick={clearSearch}
							aria-label="Clear search"
							class="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
							</svg>
						</button>
					{/if}
				</div>

				<!-- Sort -->
				<select
					bind:value={sortOrder}
					onchange={handleSortChange}
					aria-label="Sort characters"
					class="px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-sm text-[var(--text-primary)] rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
				>
					<option value="newest">Newest</option>
					<option value="oldest">Oldest</option>
					<option value="random">Random</option>
				</select>

				<!-- View Mode Toggle -->
				<div class="flex items-center bg-[var(--bg-secondary)] rounded-lg p-1 border border-[var(--border-primary)]">
					<button
						onclick={() => setViewMode('grid')}
						class="p-1.5 rounded transition {viewMode === 'grid' ? 'bg-[var(--accent-primary)] text-[var(--on-accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
						title="Grid view"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"/>
						</svg>
					</button>
					<button
						onclick={() => setViewMode('compact')}
						class="p-1.5 rounded transition {viewMode === 'compact' ? 'bg-[var(--accent-primary)] text-[var(--on-accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}"
						title="Compact view"
					>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
						</svg>
					</button>
				</div>

				<!-- Write the missing bios -->
				{#if bioProgress || missingBios.length > 0}
					<button
						onclick={writeMissingBios}
						disabled={bioProgress !== null}
						title="Write the Spark and Lens bio of everyone without one, from their description"
						class="flex items-center gap-2 px-3 py-2 bg-[var(--bg-secondary)] border border-[var(--border-primary)] text-sm text-[var(--text-primary)] rounded-xl hover:bg-[var(--bg-tertiary)] transition disabled:cursor-not-allowed"
					>
						{#if bioProgress}
							<div class="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin"></div>
							Writing bios {bioProgress.done}/{bioProgress.total}
						{:else}
							Write {missingBios.length} missing {missingBios.length === 1 ? 'bio' : 'bios'}
						{/if}
					</button>
				{/if}

				{#if totalPages > 1}
					<nav class="flex items-center gap-2 ml-auto" aria-label="Library pages, top">
						{@render pageStep('Previous page', currentPage - 1, 'M15 19l-7-7 7-7', false)}
						<span class="text-sm text-[var(--text-secondary)] min-w-12 text-center">{currentPage} / {totalPages}</span>
						{@render pageStep('Next page', currentPage + 1, 'M9 5l7 7-7 7', false)}
					</nav>
				{/if}
			</div>

			{#if loading && characters.length === 0}
				<div class="text-center py-16">
					<div
						class="w-16 h-16 border-4 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin mx-auto mb-4"
					></div>
					<p class="text-[var(--text-secondary)]">Loading characters...</p>
				</div>
			{:else if stats.total === 0}
				<div class="text-center py-16 bg-[var(--bg-secondary)] rounded-lg border border-[var(--border-primary)]">
					<svg
						class="w-16 h-16 mx-auto mb-4 text-[var(--text-muted)]"
						fill="none"
						stroke="currentColor"
						viewBox="0 0 24 24"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
						/>
					</svg>
					<p class="text-[var(--text-primary)] font-semibold mb-1">No characters yet</p>
					<p class="text-[var(--text-muted)] text-sm">Upload some character cards to get started!</p>
				</div>
			{:else if characters.length === 0}
				<div class="text-center py-16 bg-[var(--bg-secondary)] rounded-lg border border-[var(--border-primary)]">
					<svg class="w-16 h-16 mx-auto mb-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
					</svg>
					<p class="text-[var(--text-primary)] font-semibold mb-1">No matches found</p>
					<p class="text-[var(--text-muted)] text-sm">Try a different search term</p>
				</div>
			{:else if viewMode === 'grid'}
				<!-- Grid View -->
				<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 transition-opacity {loading ? 'opacity-50' : ''}">
					{#each characters as character (character.id)}
						<div
							class="relative group cursor-pointer"
							onmouseenter={() => (hoveredCharacterId = character.id)}
							onmouseleave={() => (hoveredCharacterId = null)}
							onclick={() => openProfile(character.id)}
							onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && openProfile(character.id)}
							role="button"
							tabindex="0"
						>
							<div
								class="aspect-[3/4] rounded-xl overflow-hidden shadow-lg hover:shadow-2xl transition-shadow bg-[var(--bg-tertiary)]"
							>
								<!-- Character Image -->
								{#if character.imageData || character.thumbnailData}
									<img
										src={character.imageData || character.thumbnailData}
										alt={character.name}
										class="w-full h-full object-cover"
									/>
								{:else}
									<div
										class="w-full h-full bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-secondary)]/20 flex items-center justify-center"
									>
										<svg class="w-16 h-16 text-[var(--text-muted)]" fill="currentColor" viewBox="0 0 20 20">
											<path
												fill-rule="evenodd"
												d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z"
												clip-rule="evenodd"
											/>
										</svg>
									</div>
								{/if}

								<!-- Hover Overlay with info -->
								<div
									class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
								>
									<div class="absolute bottom-0 left-0 right-0 p-4">
										<h3 class="text-white font-bold text-lg mb-1">{character.name}</h3>
										{#if character.description}
											<p class="text-white/90 text-sm line-clamp-2">
												{character.description}
											</p>
										{/if}
									</div>
								</div>

								<!-- Delete button (shows on hover) -->
								{#if hoveredCharacterId === character.id || deletingCharacterId === character.id}
									<button
										onclick={(e) => handleDelete(character.id, character.name, e)}
										disabled={deletingCharacterId === character.id}
										class="absolute top-2 left-2 bg-[var(--error)] hover:bg-red-600 text-white p-2 rounded-full shadow-lg transition-colors disabled:opacity-50"
										aria-label="Delete character"
									>
										{#if deletingCharacterId === character.id}
											<div
												class="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"
											></div>
										{:else}
											<svg
												class="w-5 h-5"
												fill="none"
												stroke="currentColor"
												viewBox="0 0 24 24"
											>
												<path
													stroke-linecap="round"
													stroke-linejoin="round"
													stroke-width="2"
													d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
												/>
											</svg>
										{/if}
									</button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{:else}
				<!-- Compact View -->
				<div class="bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-primary)] overflow-hidden transition-opacity {loading ? 'opacity-50' : ''}">
					{#each characters as character, index (character.id)}
						<div
							class="group flex items-center gap-4 p-3 cursor-pointer hover:bg-[var(--bg-tertiary)] transition {index !== characters.length - 1 ? 'border-b border-[var(--border-primary)]' : ''}"
							onclick={() => openProfile(character.id)}
							onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && openProfile(character.id)}
							onmouseenter={() => (hoveredCharacterId = character.id)}
							onmouseleave={() => (hoveredCharacterId = null)}
							role="button"
							tabindex="0"
						>
							<!-- Avatar -->
							<div class="flex-shrink-0">
								{#if character.thumbnailData || character.imageData}
									<img
										src={character.thumbnailData || character.imageData}
										alt={character.name}
										class="w-12 h-16 rounded-lg object-cover"
									/>
								{:else}
									<div class="w-12 h-16 rounded-lg bg-gradient-to-br from-[var(--accent-primary)]/20 to-[var(--accent-secondary)]/20 flex items-center justify-center">
										<span class="text-lg font-bold text-[var(--accent-primary)]">{character.name.charAt(0).toUpperCase()}</span>
									</div>
								{/if}
							</div>

							<!-- Info -->
							<div class="flex-1 min-w-0">
								<h3 class="font-semibold text-[var(--text-primary)] truncate">{character.name}</h3>
								{#if character.description}
									<p class="text-sm text-[var(--text-muted)] truncate">{character.description}</p>
								{/if}
							</div>

							<!-- Actions -->
							<div class="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition">
								<a
									href="/chat/{character.id}"
									onclick={(e) => e.stopPropagation()}
									class="p-2 text-[var(--text-muted)] hover:text-[var(--accent-primary)] hover:bg-[var(--bg-secondary)] rounded-lg transition"
									title="Start chat"
								>
									<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
									</svg>
								</a>
								<button
									onclick={(e) => handleDelete(character.id, character.name, e)}
									disabled={deletingCharacterId === character.id}
									class="p-2 text-[var(--text-muted)] hover:text-[var(--error)] hover:bg-[var(--bg-secondary)] rounded-lg transition disabled:opacity-50"
									title="Delete character"
								>
									{#if deletingCharacterId === character.id}
										<div class="w-5 h-5 border-2 border-[var(--error)] border-t-transparent rounded-full animate-spin"></div>
									{:else}
										<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
										</svg>
									{/if}
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Pages -->
			{#if totalPages > 1}
				<nav class="flex flex-wrap items-center justify-center gap-2 mt-8" aria-label="Library pages">
					{@render pageStep('Previous page', currentPage - 1, 'M15 19l-7-7 7-7')}
					{#each pageButtons as page, index (index)}
						{#if page === null}
							<span class="px-2 text-[var(--text-muted)]">...</span>
						{:else}
							<button
								onclick={() => goToPage(page)}
								aria-label="Page {page}"
								aria-current={page === currentPage ? 'page' : undefined}
								class="min-w-10 h-10 px-2 rounded-lg font-medium border transition {page === currentPage
									? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--on-accent)]'
									: 'bg-[var(--bg-secondary)] border-[var(--border-primary)] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]'}"
							>
								{page}
							</button>
						{/if}
					{/each}
					{@render pageStep('Next page', currentPage + 1, 'M9 5l7 7-7 7')}
				</nav>
			{/if}
		</div>
	</div>

	<!-- Character Profile Modal -->
	<CharacterProfile
		character={selectedCharacter}
		onClose={() => {
			selectedCharacter = null;
			// A bio may have been written or removed in there
			loadMissingBios();
		}}
		onUpdate={loadCharacters}
	/>
</MainLayout>
