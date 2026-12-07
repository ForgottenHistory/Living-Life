<script lang="ts" module>
	/** Mirrors the server's worldInfoService types. */
	interface ListItem {
		name: string;
		description: string;
	}

	interface WorldAttribute {
		name: string;
		type: 'text' | 'list';
		value: string | ListItem[];
	}

	export interface EntityState {
		attributes: WorldAttribute[];
	}

	export type WorldStateData = Record<string, EntityState>;
</script>

<script lang="ts">
	import { slide } from 'svelte/transition';
	import { browser } from '$app/environment';

	/**
	 * The World panel (ported from Tenants): how the character is right now —
	 * mood, a passing thought, where they are, clothes, look — and where you
	 * are. Entities are keyed by the character's name, and `user` for you.
	 *
	 * A card beside the conversation: glass over the art on the Scene Stage,
	 * solid in the plain chat. Collapses to a strip (remembered per browser).
	 * Without `onRefresh` and `onLookAtItem` (an ended encounter) it's read-only.
	 * `onLookAtItem` is the eye beside each item: the `look_item` scene action.
	 * It's given the entity key (`user` for you), not the label.
	 */

	let {
		worldState,
		loading,
		glass = false,
		onRefresh,
		onLookAtItem
	}: {
		worldState: WorldStateData | null;
		loading: boolean;
		glass?: boolean;
		onRefresh?: () => void;
		onLookAtItem?: (owner: string, itemName: string, itemDescription: string) => void;
	} = $props();

	let collapsed = $state(browser ? localStorage.getItem('worldPanelCollapsed') === 'true' : false);
	// Sections and list items the player has folded / unfolded
	let foldedSections = $state<Set<string>>(new Set());
	let openItems = $state<Set<string>>(new Set());

	$effect(() => {
		if (browser) localStorage.setItem('worldPanelCollapsed', String(collapsed));
	});

	function toggle(set: Set<string>, key: string): Set<string> {
		const next = new Set(set);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		return next;
	}

	const entityLabel = (key: string) => (key === 'user' ? 'You' : key);
	const attrLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

	// Icon per known attribute (Tenants' set). Monochrome, as the theme is.
	const ICONS: Record<string, string> = {
		mood: 'M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
		thinking:
			'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z',
		position:
			'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z',
		clothes:
			'M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01',
		body: 'M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z'
	};
	const FALLBACK_ICON = 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z';

	function hasContent(entity: EntityState): boolean {
		return entity.attributes.some((a) =>
			typeof a.value === 'string' ? a.value.trim() !== '' : Array.isArray(a.value) && a.value.length > 0
		);
	}

	// The character first, you last
	let entities = $derived(
		Object.entries(worldState ?? {})
			.filter(([, e]) => hasContent(e))
			.sort(([a], [b]) => Number(a === 'user') - Number(b === 'user'))
	);
</script>

<aside
	aria-label="World"
	class="{collapsed ? 'w-12' : 'w-80'} max-h-full flex-shrink-0 flex flex-col overflow-hidden rounded-2xl border border-[var(--border-primary)] transition-all duration-200 {glass
		? 'bg-[var(--bg-primary)]/75 backdrop-blur-md'
		: 'bg-[var(--bg-secondary)]'}"
>
	<div
		class="p-3 border-b border-[var(--border-primary)] flex items-center {collapsed ? 'justify-center' : 'justify-between'}"
	>
		{#if !collapsed}
			<h2 class="font-semibold text-[var(--text-primary)]">World</h2>
			<div class="flex items-center gap-1">
				{#if onRefresh}
					<button
						onclick={onRefresh}
						disabled={loading}
						class="p-1.5 hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded transition disabled:opacity-50 disabled:cursor-not-allowed"
						title="Refresh"
						aria-label="Refresh the World panel"
					>
						<svg class="w-4 h-4 {loading ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
							/>
						</svg>
					</button>
				{/if}
				<button
					onclick={() => (collapsed = true)}
					class="p-1.5 hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded transition"
					title="Collapse"
					aria-label="Collapse the World panel"
				>
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
					</svg>
				</button>
			</div>
		{:else}
			<button
				onclick={() => (collapsed = false)}
				class="p-1.5 hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded transition"
				title="Expand World panel"
				aria-label="Expand the World panel"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
				</svg>
			</button>
		{/if}
	</div>

	{#if !collapsed}
		<div class="flex-1 min-h-0 overflow-y-auto {loading ? 'opacity-60' : ''}">
			{#if entities.length > 0}
				{#each entities as [key, entity] (key)}
					{@const open = !foldedSections.has(key)}
					<button
						onclick={() => (foldedSections = toggle(foldedSections, key))}
						aria-expanded={open}
						class="w-full flex items-center justify-between p-3 hover:bg-[var(--bg-tertiary)] transition border-b border-[var(--border-primary)]"
					>
						<span class="text-sm font-medium text-[var(--text-primary)]">{entityLabel(key)}</span>
						<svg
							class="w-4 h-4 text-[var(--text-muted)] transition-transform duration-200 {open ? 'rotate-180' : ''}"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
						</svg>
					</button>

					{#if open}
						<div class="py-1" transition:slide={{ duration: 200 }}>
							{#each entity.attributes as attr (attr.name)}
								{@const icon = ICONS[attr.name.toLowerCase()] ?? FALLBACK_ICON}
								{#if attr.type === 'text' && typeof attr.value === 'string' && attr.value.trim()}
									<div class="px-3 py-2 flex items-start gap-2">
										<svg class="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
											<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={icon} />
										</svg>
										<div class="min-w-0">
											<span class="text-xs text-[var(--text-muted)] uppercase tracking-wide">{attrLabel(attr.name)}</span>
											<p class="text-sm text-[var(--text-secondary)] {attr.name === 'thinking' ? 'italic' : ''}">
												{attr.value}
											</p>
										</div>
									</div>
								{:else if attr.type === 'list' && Array.isArray(attr.value) && attr.value.length > 0}
									<div class="px-3 pt-2 pb-1">
										<span class="text-xs text-[var(--text-muted)] uppercase tracking-wide flex items-center gap-2">
											<svg class="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
												<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d={icon} />
											</svg>
											{attrLabel(attr.name)}
										</span>
									</div>
									{#each attr.value as item, i (i)}
										{@const itemKey = `${key}-${attr.name}-${i}`}
										{@const itemOpen = openItems.has(itemKey)}
										<div class="flex items-center pr-3 hover:bg-[var(--bg-tertiary)] transition">
											<button
												onclick={() => (openItems = toggle(openItems, itemKey))}
												aria-expanded={itemOpen}
												class="flex-1 min-w-0 text-left flex items-center gap-2 py-1.5 pl-9"
											>
												<svg
													class="w-3 h-3 text-[var(--text-muted)] transition-transform duration-200 flex-shrink-0 {itemOpen ? 'rotate-90' : ''}"
													fill="currentColor"
													viewBox="0 0 20 20"
												>
													<path d="M6 6L14 10L6 14V6Z" />
												</svg>
												<span class="text-sm text-[var(--text-secondary)] truncate">{item.name}</span>
											</button>
											{#if onLookAtItem}
												<button
													onclick={() => onLookAtItem(key, item.name, item.description)}
													disabled={loading}
													class="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--border-primary)] rounded transition disabled:opacity-40"
													title="Look at {item.name}"
													aria-label="Look at {entityLabel(key) === 'You' ? 'your' : `${entityLabel(key)}'s`} {item.name}"
												>
													<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
														<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
														<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
													</svg>
												</button>
											{/if}
										</div>
										{#if itemOpen}
											<p class="px-3 pb-2 pl-14 text-sm text-[var(--text-muted)]" transition:slide={{ duration: 150 }}>
												{item.description}
											</p>
										{/if}
									{/each}
								{/if}
							{/each}
						</div>
					{/if}
				{/each}
			{:else if loading}
				<div class="flex items-center justify-center py-8">
					<div class="animate-spin rounded-full h-6 w-6 border-2 border-[var(--accent-primary)] border-t-transparent"></div>
					<span class="ml-2 text-sm text-[var(--text-muted)]">Writing…</span>
				</div>
			{:else}
				<div class="text-center py-8 px-4">
					<p class="text-sm text-[var(--text-muted)]">Nothing written yet</p>
					{#if onRefresh}
						<button onclick={onRefresh} class="mt-2 text-sm text-[var(--text-primary)] underline hover:no-underline">
							Write it now
						</button>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</aside>
