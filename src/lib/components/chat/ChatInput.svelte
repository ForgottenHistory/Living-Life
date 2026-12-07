<script lang="ts">
	import type { ImpersonateStyle } from '$lib/types/chat';

	interface Props {
		disabled: boolean;
		hasAssistantMessages: boolean;
		impersonating: boolean;
		generatingImage: boolean;
		onSend: (message: string) => void;
		// Optional: a chat that doesn't offer one of these leaves it out, and its
		// button isn't shown (encounter scenes have no images yet).
		onGenerate?: () => void;
		onRegenerate: () => void;
		onImpersonate?: (style: ImpersonateStyle) => void;
		onGenerateImage?: (type: 'character' | 'user' | 'scene' | 'raw') => void;
		/** See-through bar, for pages with art behind the chat (encounter scene stage). */
		translucent?: boolean;
	}

	let { disabled, hasAssistantMessages, impersonating, generatingImage, onSend, onGenerate, onRegenerate, onImpersonate, onGenerateImage, translucent = false }: Props = $props();

	let input = $state('');
	let showImageDropdown = $state(false);
	let showImpersonateDropdown = $state(false);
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
		// scrollHeight leaves out the border, which the height includes
		const border = textareaRef.offsetHeight - textareaRef.clientHeight;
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

	function handleImpersonate(style: ImpersonateStyle) {
		showImpersonateDropdown = false;
		onImpersonate?.(style);
	}

	function handleClickOutside(e: MouseEvent) {
		const target = e.target as HTMLElement;
		if (!target.closest('.image-dropdown-container')) {
			showImageDropdown = false;
		}
		if (!target.closest('.impersonate-dropdown-container')) {
			showImpersonateDropdown = false;
		}
	}
</script>

<svelte:window onclick={handleClickOutside} />

<div
	class="border-t px-6 py-4 {translucent
		? 'bg-[var(--bg-primary)]/60 backdrop-blur border-[var(--border-primary)]/60'
		: 'bg-[var(--bg-secondary)] border-[var(--border-primary)]'}"
>
	<div class="max-w-4xl mx-auto flex items-end gap-3">
		<div class="flex items-center">
			<!-- Impersonate Dropdown -->
			{#if onImpersonate}
				<div class="relative impersonate-dropdown-container">
					<button
						onclick={() => (showImpersonateDropdown = !showImpersonateDropdown)}
						disabled={disabled || impersonating}
						class="p-3 text-[var(--text-muted)] hover:text-[var(--accent-primary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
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
					class="p-3 text-[var(--text-muted)] hover:text-[var(--accent-secondary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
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
			<button
				onclick={onRegenerate}
				disabled={disabled || !hasAssistantMessages}
				class="p-3 text-[var(--text-muted)] hover:text-[var(--text-secondary)] disabled:opacity-30 disabled:cursor-not-allowed transition rounded-lg hover:bg-[var(--bg-tertiary)]"
				title="Regenerate last response"
			>
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
				</svg>
			</button>
		</div>
		<div class="rp-input-wrapper flex-1">
			<textarea
				bind:this={textareaRef}
				bind:value={input}
				oninput={handleInput}
				onscroll={syncScroll}
				onkeydown={handleKeydown}
				placeholder={impersonating ? "Generating..." : "Type a message..."}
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
			class="px-6 py-3 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-lg font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition"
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
