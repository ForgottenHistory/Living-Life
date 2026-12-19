<script lang="ts">
	import type { ImpersonateStyle, SceneActionType } from '$lib/types/chat';

	interface Props {
		disabled: boolean;
		hasAssistantMessages: boolean;
		impersonating: boolean;
		generatingImage: boolean;
		onSend: (message: string) => void;
		// Optional: a chat that doesn't offer one of these leaves it out, and its
		// button isn't shown (encounter scenes have no images yet).
		onGenerate?: () => void;
		onRegenerate?: () => void;
		onImpersonate?: (style: ImpersonateStyle) => void;
		onGenerateImage?: (type: 'character' | 'user' | 'scene' | 'raw') => void;
		/** Scene actions menu (encounters): the narrator looks, explores, narrates. */
		onSceneAction?: (type: SceneActionType) => void;
		/** Location actions menu (encounters): go somewhere else together. */
		onGoSomewhere?: () => void;
		/** Location actions menu (encounters): let time pass where you are. */
		onPassTime?: () => void;
		/** Location actions menu (texting): record a meetup you've agreed. */
		onPlanMeetup?: () => void;
		/** Location actions menu (texting): record a visit to their place. */
		onMeetAtTheirPlace?: () => void;
		/** Who "Look at …" names, in the scene actions menu. */
		characterName?: string;
		/** See-through bar, for pages with art behind the chat (encounter scene stage). */
		translucent?: boolean;
		/** Tighter bar and buttons, for a narrow column (the phone's thread). */
		compact?: boolean;
	}

	let { disabled, hasAssistantMessages, impersonating, generatingImage, onSend, onGenerate, onRegenerate, onImpersonate, onGenerateImage, onSceneAction, onGoSomewhere, onPassTime, onPlanMeetup, onMeetAtTheirPlace, characterName = 'them', translucent = false, compact = false }: Props = $props();

	let input = $state('');
	let showImageDropdown = $state(false);
	let showImpersonateDropdown = $state(false);
	let showActionsDropdown = $state(false);
	let showLocationDropdown = $state(false);
	let textareaRef = $state<HTMLTextAreaElement | undefined>(undefined);
	let highlightRef = $state<HTMLDivElement | undefined>(undefined);

	export function setInput(text: string) {
		input = text;
		// Grow to fit (an impersonated line can be several lines long)
		requestAnimationFrame(() => resizeTextarea());
	}

	// Grows with what you write, as in Tenants: up to about 8 lines, then scrolls
	function resizeTextarea() {
		if (!textareaRef) return;
		const maxHeight = 200;
		// scrollHeight leaves out the border, which the height includes. Read it from
		// the style, not offsetHeight - clientHeight: under browser zoom those round
		// differently depending on the current height, so the box flipped a pixel
		// on every key and shook everything around it
		const style = getComputedStyle(textareaRef);
		const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
		// Reset to zero to get an accurate scrollHeight
		textareaRef.style.height = '0px';
		const newHeight = Math.min(textareaRef.scrollHeight + border, maxHeight);
		textareaRef.style.height = newHeight + 'px';
		// The coloured copy behind it has to match, or the bar stays at the old height
		if (highlightRef) {
			highlightRef.style.height = newHeight + 'px';
		}
		// Scroll only once it's at the max height
		textareaRef.style.overflowY = newHeight >= maxHeight ? 'auto' : 'hidden';
	}

	function handleInput() {
		resizeTextarea();
		syncScroll();
	}

	function syncScroll() {
		if (textareaRef && highlightRef) {
			highlightRef.scrollTop = textareaRef.scrollTop;
			highlightRef.scrollLeft = textareaRef.scrollLeft;
		}
	}

	function escapeHtml(text: string): string {
		return text
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;');
	}

	// Colours *actions* and "speech" as you type (Tenants). Escaped first, so
	// what you type can't become HTML.
	function formatInput(text: string): string {
		if (!text) return '\n';
		const escaped = escapeHtml(text);
		return escaped
			.replace(/"([^"]*)"/g, '<span class="rp-dialogue">"$1"</span>')
			.replace(/\*([^*]+)\*/g, '<span class="rp-action">*$1*</span>') + '\n';
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		}
	}

	function handleSubmit() {
		if (disabled) return;

		const message = input.trim();
		if (message) {
			onSend(message);
			input = '';
			// Shrink back down, once the cleared value is in the DOM
			requestAnimationFrame(() => resizeTextarea());
		} else {
			onGenerate?.();
		}
	}

	function handleImageGenerate(type: 'character' | 'user' | 'scene' | 'raw') {
		showImageDropdown = false;
		onGenerateImage?.(type);
	}

	function handleSceneAction(type: SceneActionType) {
		showActionsDropdown = false;
		onSceneAction?.(type);
	}

	function handleImpersonate(style: ImpersonateStyle) {
		showImpersonateDropdown = false;
		onImpersonate?.(style);
	}

	function handleClickOutside(e: MouseEvent) {
		const target = e.target as HTMLElement;
		if (!target.closest('.image-dropdown-container')) {
			showImageDropdown = false;
		}
		if (!target.closest('.actions-dropdown-container')) {
			showActionsDropdown = false;
		}
		if (!target.closest('.location-dropdown-container')) {
			showLocationDropdown = false;
		}
		if (!target.closest('.impersonate-dropdown-container')) {
			showImpersonateDropdown = false;
		}
	}
</script>

<svelte:window onclick={handleClickOutside} />

<div
	class="border-t {compact ? 'px-2 py-2' : 'px-6 py-4'} {translucent
		? 'bg-[var(--bg-primary)]/60 backdrop-blur border-[var(--border-primary)]/60'
		: 'bg-[var(--bg-secondary)] border-[var(--border-primary)]'}"
>
	<div class="max-w-4xl mx-auto flex items-end {compact ? 'gap-1' : 'gap-3'}">
		<div class="flex items-center">
			<!-- Scene Actions Dropdown (Tenants): the narrator describes something -->
			{#if onSceneAction}
				<div class="relative actions-dropdown-container">
					<button
						onclick={() => (showActionsDropdown = !showActionsDropdown)}
						{disabled}
						class="{compact ? 'p-1.5' : 'p-3'} text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
						title="Scene actions"
						aria-label="Scene actions"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/>
						</svg>
					</button>
					{#if showActionsDropdown}
						<div class="absolute bottom-full left-0 mb-2 w-52 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] rounded-xl shadow-xl overflow-hidden z-50">
								<button
									onclick={() => handleSceneAction('look_character')}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
									</svg>
									<span class="truncate">Look at {characterName}</span>
								</button>
								<div class="border-t border-[var(--border-primary)]"></div>
								<button
									onclick={() => handleSceneAction('look_scene')}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
									</svg>
									<span class="truncate">Look at Scene</span>
								</button>
								<button
									onclick={() => handleSceneAction('explore_scene')}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
									</svg>
									<span class="truncate">Explore Scene</span>
								</button>
								<button
									onclick={() => handleSceneAction('narrate')}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"/>
									</svg>
									<span class="truncate">Narrate Scene</span>
								</button>
						</div>
					{/if}
				</div>
			{/if}
			<!-- Location actions: where you are (encounters), where you'll meet (texting) -->
			{#if onGoSomewhere || onPlanMeetup}
				<div class="relative location-dropdown-container">
					<button
						onclick={() => (showLocationDropdown = !showLocationDropdown)}
						{disabled}
						class="{compact ? 'p-1.5' : 'p-3'} text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
						title="Location"
						aria-label="Location"
					>
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/>
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"/>
						</svg>
					</button>
					{#if showLocationDropdown}
						<div class="absolute bottom-full left-0 mb-2 w-56 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] rounded-xl shadow-xl overflow-hidden z-50">
							{#if onGoSomewhere}
								<button
									onclick={() => {
										showLocationDropdown = false;
										onGoSomewhere?.();
									}}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6"/>
									</svg>
									<span class="truncate">Go somewhere together</span>
								</button>
							{/if}
							{#if onPlanMeetup}
								<button
									onclick={() => {
										showLocationDropdown = false;
										onPlanMeetup?.();
									}}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
									</svg>
									<span class="truncate">Plan a meetup</span>
								</button>
							{/if}
							{#if onMeetAtTheirPlace}
								<button
									onclick={() => {
										showLocationDropdown = false;
										onMeetAtTheirPlace?.();
									}}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>
									</svg>
									<span class="truncate">Meet at their place</span>
								</button>
							{/if}
							{#if onPassTime}
								<button
									onclick={() => {
										showLocationDropdown = false;
										onPassTime?.();
									}}
									class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
								>
									<svg class="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>
									</svg>
									<span class="truncate">Pass time</span>
								</button>
							{/if}
						</div>
					{/if}
				</div>
			{/if}
			<!-- Impersonate Dropdown -->
			{#if onImpersonate}
				<div class="relative impersonate-dropdown-container">
					<button
						onclick={() => (showImpersonateDropdown = !showImpersonateDropdown)}
						disabled={disabled || impersonating}
						class="{compact ? 'p-1.5' : 'p-3'} text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
						title="Impersonate (AI writes as you)"
					>
						{#if impersonating}
							<div class="w-5 h-5 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin"></div>
						{:else}
							<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
							</svg>
						{/if}
					</button>
					{#if showImpersonateDropdown}
						<div class="absolute bottom-full left-0 mb-2 w-44 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] rounded-xl shadow-xl overflow-hidden z-50">
							<button
								onclick={() => handleImpersonate('serious')}
								class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
								</svg>
								Serious
							</button>
							<button
								onclick={() => handleImpersonate('sarcastic')}
								class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
								</svg>
								Sarcastic
							</button>
							<button
								onclick={() => handleImpersonate('flirty')}
								class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"/>
								</svg>
								Flirty
							</button>
							<button
								onclick={() => handleImpersonate('impersonate')}
								class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
							>
								<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
								</svg>
								Impersonate
							</button>
						</div>
					{/if}
				</div>
			{/if}
			{#if onGenerateImage}
			<!-- Image Generation Button with Dropdown -->
			<div class="relative image-dropdown-container">
				<button
					onclick={() => (showImageDropdown = !showImageDropdown)}
					disabled={disabled || generatingImage}
					class="{compact ? 'p-1.5' : 'p-3'} text-[var(--text-muted)] hover:text-[var(--accent-secondary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
					title="Generate Image"
				>
					{#if generatingImage}
						<div class="w-5 h-5 border-2 border-[var(--accent-secondary)] border-t-transparent rounded-full animate-spin"></div>
					{:else}
						<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/>
						</svg>
					{/if}
				</button>
				{#if showImageDropdown}
					<div class="absolute bottom-full left-0 mb-2 w-44 bg-[var(--bg-tertiary)] border border-[var(--border-primary)] rounded-xl shadow-xl overflow-hidden z-50">
						<button
							onclick={() => handleImageGenerate('character')}
							class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/>
							</svg>
							Character
						</button>
						<button
							onclick={() => handleImageGenerate('user')}
							class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
							</svg>
							User
						</button>
						<button
							onclick={() => handleImageGenerate('scene')}
							class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"/>
							</svg>
							Scene
						</button>
						<div class="border-t border-[var(--border-primary)]"></div>
						<button
							onclick={() => handleImageGenerate('raw')}
							class="w-full px-4 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition flex items-center gap-3"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
							</svg>
							Raw
						</button>
					</div>
				{/if}
			</div>
			{/if}
			{#if onRegenerate}
			<button
				onclick={onRegenerate}
				disabled={disabled || !hasAssistantMessages}
				class="{compact ? 'p-1.5' : 'p-3'} text-[var(--text-muted)] hover:text-[var(--text-secondary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
				title="Regenerate last response"
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
				</svg>
			</button>
			{/if}
		</div>
		<div class="rp-input-wrapper flex-1">
			<textarea
				bind:this={textareaRef}
				bind:value={input}
				oninput={handleInput}
				onscroll={syncScroll}
				onkeydown={handleKeydown}
				placeholder={impersonating ? "Generating..." : compact ? "Message" : "Type a message..."}
				disabled={impersonating}
				rows="1"
				class="rp-input-textarea"
			></textarea>
			<div
				bind:this={highlightRef}
				class="rp-input-highlight"
				aria-hidden="true"
			>{@html formatInput(input)}</div>
		</div>
		<button
			onclick={handleSubmit}
			{disabled}
			class="{compact ? 'px-3 py-2.5 text-sm' : 'px-6 py-3'} bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-lg font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition"
			title={input.trim() || !onGenerate ? 'Send message' : 'Generate bot response'}
		>
			{#if input.trim() || !onGenerate}
				Send
			{:else}
				Generate
			{/if}
		</button>
	</div>
</div>

<style>
	/* Grid overlay: both children occupy the same grid cell */
	.rp-input-wrapper {
		display: grid;
	}

	.rp-input-wrapper > * {
		grid-area: 1 / 1;
	}

	/* Shared text properties for pixel-perfect alignment */
	.rp-input-textarea,
	.rp-input-highlight {
		font-family: inherit;
		font-size: 0.875rem;
		line-height: 1.5rem;
		padding: 0.75rem 1rem;
		border: 1px solid transparent;
		border-radius: 0.5rem;
		box-sizing: border-box;
		white-space: pre-wrap;
		word-wrap: break-word;
		overflow-wrap: break-word;
	}

	/* Textarea: on top, visible border/caret, transparent text/bg */
	.rp-input-textarea {
		position: relative;
		z-index: 2;
		width: 100%;
		min-height: calc(1.5rem + 1.5rem + 2px);
		max-height: 200px;
		border-color: var(--border-primary);
		background: transparent;
		color: transparent;
		caret-color: var(--text-primary);
		resize: none;
		outline: none;
		overflow-y: hidden;
		scrollbar-width: none;
		-ms-overflow-style: none;
	}

	.rp-input-textarea::-webkit-scrollbar {
		display: none;
	}

	.rp-input-textarea:focus {
		box-shadow: 0 0 0 2px var(--accent-primary);
		border-color: transparent;
	}

	.rp-input-textarea::placeholder {
		color: var(--text-muted);
	}

	.rp-input-textarea:disabled {
		opacity: 0.5;
	}

	/* Highlight div: behind textarea, shows colored text + background */
	.rp-input-highlight {
		z-index: 1;
		pointer-events: none;
		overflow: hidden;
		background: var(--bg-tertiary);
		color: var(--text-primary);
	}

	.rp-input-highlight :global(.rp-dialogue) {
		color: var(--accent-hover);
	}

	/* Colour only — NEVER font-style, font-weight, or anything else that changes
	   glyph advance widths. This div has to occupy exactly the same space as the
	   textarea laid over it, character for character: the caret is drawn by the
	   textarea, so any metric drift here puts the caret visibly off the character
	   it is actually on, and typing or deleting hits the wrong spot. It was
	   italic, and the system italic face is ~2.6% narrower, so a long *action*
	   block pushed everything after it ~29px out of alignment. */
	.rp-input-highlight :global(.rp-action) {
		color: var(--text-muted);
	}
</style>
