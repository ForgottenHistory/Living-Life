<script lang="ts">
	import type { ImpersonateStyle } from '$lib/types/chat';

	/**
	 * The compose bar of a text thread, as a messaging app has it: one + for
	 * everything that isn't typing (plan a meetup, write it for me, another
	 * version of their reply), a rounded field, and a round button inside it
	 * that sends, or with nothing typed has them text again (Generate).
	 * ChatInput stays the encounters' bar, with its roleplay colouring.
	 */
	let {
		disabled,
		canReroll,
		impersonating,
		characterName,
		onSend,
		onGenerate,
		onRegenerate,
		onImpersonate,
		onPlanMeetup,
		onMeetAtTheirPlace,
		onRemove,
		onBlock,
		blockLabel = 'Block this number',
		roomy = false
	}: {
		disabled: boolean;
		canReroll: boolean;
		impersonating: boolean;
		characterName: string;
		onSend: (message: string) => void;
		/** Optional, like the menu's items: a thread that doesn't offer one leaves it out. */
		onGenerate?: () => void;
		onRegenerate?: () => void;
		onImpersonate?: (style: ImpersonateStyle) => void;
		onPlanMeetup?: () => void;
		onMeetAtTheirPlace?: () => void;
		/** Someone in your phone: take them out of it. */
		onRemove?: () => void;
		/** Block them (a number you don't have, or someone in your phone). */
		onBlock?: () => void;
		blockLabel?: string;
		/** The thread's page: a little more room around it than inside the phone. */
		roomy?: boolean;
	} = $props();

	let input = $state('');
	let menuOpen = $state(false);
	let field = $state<HTMLTextAreaElement | undefined>(undefined);
	let hasText = $derived(input.trim().length > 0);

	export function setInput(text: string) {
		input = text;
		requestAnimationFrame(() => {
			resize();
			field?.focus();
		});
	}

	// Grows with what you write, up to about six lines, then scrolls
	function resize() {
		if (!field) return;
		field.style.height = '0px';
		const height = Math.min(field.scrollHeight, 144);
		field.style.height = `${height}px`;
		field.style.overflowY = height >= 144 ? 'auto' : 'hidden';
	}

	function submit() {
		if (disabled) return;
		const message = input.trim();
		if (!message) {
			onGenerate?.();
			return;
		}
		onSend(message);
		input = '';
		requestAnimationFrame(resize);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			submit();
		}
	}

	function choose(run: () => void) {
		menuOpen = false;
		run();
	}

	function onWindowClick(event: MouseEvent) {
		if (!(event.target as Element).closest?.('.composer-menu')) menuOpen = false;
	}

	function onWindowKey(event: KeyboardEvent) {
		if (event.key === 'Escape' && menuOpen) {
			event.stopPropagation();
			menuOpen = false;
		}
	}

	const STYLES: { style: ImpersonateStyle; label: string }[] = [
		{ style: 'impersonate', label: 'As you' },
		{ style: 'serious', label: 'Serious' },
		{ style: 'sarcastic', label: 'Sarcastic' },
		{ style: 'flirty', label: 'Flirty' }
	];

	const ITEM =
		'w-full flex items-center gap-3 px-3.5 py-2.5 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] disabled:opacity-40 disabled:hover:bg-transparent transition';
</script>

<svelte:window onclick={onWindowClick} onkeydowncapture={onWindowKey} />

<div class="flex-shrink-0 flex items-end gap-2 {roomy ? 'w-full max-w-4xl mx-auto px-4 pb-4 pt-3' : 'px-3 pb-3 pt-2'}">
	<!-- Everything that isn't typing -->
	<div class="composer-menu relative flex-shrink-0">
		<button
			type="button"
			onclick={() => (menuOpen = !menuOpen)}
			disabled={disabled && !menuOpen}
			class="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-primary)] disabled:opacity-40 transition"
			aria-label="More"
			aria-expanded={menuOpen}
		>
			{#if impersonating}
				<span class="w-4 h-4 border-2 border-[var(--text-secondary)] border-t-transparent rounded-full animate-spin" aria-hidden="true"></span>
			{:else}
				<svg class="w-5 h-5 transition-transform {menuOpen ? 'rotate-45' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 5v14M5 12h14" />
				</svg>
			{/if}
		</button>

		{#if menuOpen}
			<div
				class="absolute bottom-full left-0 mb-2 w-60 py-1.5 rounded-2xl bg-[var(--bg-tertiary)] border border-[var(--border-primary)] shadow-2xl z-50 animate-slide-up"
				role="menu"
			>
				{#if onPlanMeetup}
					<button type="button" role="menuitem" class={ITEM} onclick={() => choose(onPlanMeetup)}>
						<svg class="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
						</svg>
						Plan a meetup
					</button>
				{/if}
				{#if onMeetAtTheirPlace}
					<button type="button" role="menuitem" class={ITEM} onclick={() => choose(onMeetAtTheirPlace)}>
						<svg class="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
						</svg>
						Meet at their place
					</button>
				{/if}
				{#if onImpersonate}
					{#if onPlanMeetup || onMeetAtTheirPlace}<div class="my-1.5 border-t border-[var(--border-primary)]"></div>{/if}
					<p class="px-3.5 pt-1 pb-1.5 text-[0.65rem] uppercase tracking-wider text-[var(--text-muted)]">Write it for me</p>
					<div class="px-3 pb-2 grid grid-cols-2 gap-1.5">
						{#each STYLES as option (option.style)}
							<button
								type="button"
								role="menuitem"
								onclick={() => choose(() => onImpersonate(option.style))}
								disabled={disabled}
								class="px-2.5 py-1.5 rounded-full text-xs text-[var(--text-primary)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] hover:border-[var(--border-secondary)] disabled:opacity-40 transition"
							>
								{option.label}
							</button>
						{/each}
					</div>
				{/if}
				{#if onRegenerate}
					<div class="my-1.5 border-t border-[var(--border-primary)]"></div>
					<button type="button" role="menuitem" class={ITEM} onclick={() => choose(onRegenerate)} disabled={disabled || !canReroll}>
						<svg class="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
						</svg>
						Rewrite {characterName}'s reply
					</button>
				{/if}
				{#if (onRemove || onBlock) && (onPlanMeetup || onMeetAtTheirPlace || onImpersonate || onRegenerate)}
					<div class="my-1.5 border-t border-[var(--border-primary)]"></div>
				{/if}
				{#if onRemove}
					<button type="button" role="menuitem" class={ITEM} onclick={() => choose(onRemove)}>
						<svg class="w-4 h-4 text-[var(--text-muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7a4 4 0 11-8 0 4 4 0 018 0zM9 14a6 6 0 00-6 6v1h12v-1a6 6 0 00-6-6zM21 12h-6" />
						</svg>
						Remove from contacts
					</button>
				{/if}
				{#if onBlock}
					<button type="button" role="menuitem" class="w-full flex items-center gap-3 px-3.5 py-2.5 text-left text-sm text-[var(--error)] hover:bg-[var(--bg-secondary)] transition" onclick={() => choose(onBlock)}>
						<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
						</svg>
						{blockLabel}
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<!-- The field, with its button inside -->
	<div
		class="flex-1 min-w-0 flex items-end gap-1 rounded-[1.4rem] bg-[var(--bg-tertiary)] border border-[var(--border-primary)] focus-within:border-[var(--border-secondary)] transition pl-4 pr-1 py-1"
	>
		<textarea
			bind:this={field}
			bind:value={input}
			oninput={resize}
			onkeydown={onKeydown}
			rows="1"
			placeholder={impersonating ? 'Writing…' : 'Message'}
			disabled={impersonating}
			class="flex-1 min-w-0 resize-none bg-transparent py-[0.4rem] text-sm leading-6 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none overflow-hidden disabled:opacity-50"
		></textarea>
		<button
			type="button"
			onclick={submit}
			disabled={disabled || (!hasText && !onGenerate)}
			class="w-8 h-8 flex-shrink-0 rounded-full flex items-center justify-center transition disabled:opacity-40 {hasText
				? 'bg-gradient-to-br from-[var(--user-bubble-from)] to-[var(--user-bubble-to)] text-[var(--text-primary)] hover:brightness-110'
				: 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-primary)]'}"
			aria-label={hasText ? 'Send' : `Let ${characterName} text`}
			title={hasText ? 'Send' : `Nothing to say? Let ${characterName} text`}
		>
			{#if hasText || !onGenerate}
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 19V5m0 0l-6 6m6-6l6 6" />
				</svg>
			{:else}
				<!-- A typing bubble: their turn -->
				<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
				</svg>
			{/if}
		</button>
	</div>
</div>
