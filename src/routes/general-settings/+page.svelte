<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';

	let { data }: { data: PageData } = $props();

	let saving = $state(false);
	let message = $state<{ type: 'success' | 'error'; text: string } | null>(null);
	let chatLayout = $state<'bubbles' | 'discord'>('bubbles');
	let avatarStyle = $state<'circle' | 'rounded'>('circle');
	let textCleanupEnabled = $state(true);
	let autoWrapActions = $state(false);
	let sceneRecallPercent = $state(15);
	let textImageCooldown = $state(3);
	let textsPerDay = $state(1.5);
	let strangerTextShare = $state(25);
	let textMoneyCooldown = $state(0);
	let textReactionCooldown = $state(4);
	let textThoughtFrequency = $state(5);
	let textMoodFrequency = $state(5);
	let anonymousStrangers = $state(false);
	let approachStartsChat = $state(false);
	let sceneStageChat = $state(true);
	let hackImages = $state(false);
	let lensImages = $state(false);
	let worldSidebarEnabled = $state(false);
	let autoWorldStateEnabled = $state(false);
	let autoWorldStateMinMessages = $state(5);
	let autoWorldStateMaxMessages = $state(12);
	let loading = $state(true);

	// Load settings on mount
	$effect(() => {
		loadSettings();
	});

	async function loadSettings() {
		try {
			const res = await fetch('/api/settings');
			if (res.ok) {
				const data = await res.json();
				chatLayout = data.chatLayout || 'bubbles';
				avatarStyle = data.avatarStyle || 'circle';
				textCleanupEnabled = data.textCleanupEnabled ?? true;
				autoWrapActions = data.autoWrapActions ?? false;
				sceneRecallPercent = data.sceneRecallPercent ?? 15;
				textImageCooldown = data.textImageCooldown ?? 3;
				textsPerDay = data.textsPerDay ?? 1.5;
				strangerTextShare = data.strangerTextShare ?? 25;
				textMoneyCooldown = data.textMoneyCooldown ?? 0;
				textReactionCooldown = data.textReactionCooldown ?? 4;
				textThoughtFrequency = data.textThoughtFrequency ?? 5;
				textMoodFrequency = data.textMoodFrequency ?? 5;
				anonymousStrangers = data.anonymousStrangers ?? false;
				approachStartsChat = data.approachStartsChat ?? false;
				sceneStageChat = data.sceneStageChat ?? true;
				hackImages = data.hackImages ?? false;
				lensImages = data.lensImages ?? false;
				worldSidebarEnabled = data.worldSidebarEnabled ?? false;
				autoWorldStateEnabled = data.autoWorldStateEnabled ?? false;
				autoWorldStateMinMessages = data.autoWorldStateMinMessages ?? 5;
				autoWorldStateMaxMessages = data.autoWorldStateMaxMessages ?? 12;
			}
		} catch (err) {
			console.error('Failed to load settings:', err);
		} finally {
			loading = false;
		}
	}

	async function saveSettings() {
		saving = true;
		message = null;

		try {
			const res = await fetch('/api/settings', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat, hackImages, lensImages, worldSidebarEnabled, autoWorldStateEnabled, autoWorldStateMinMessages, autoWorldStateMaxMessages, textImageCooldown, textMoneyCooldown, textReactionCooldown, textThoughtFrequency, textMoodFrequency, textsPerDay, strangerTextShare })
			});

			if (res.ok) {
				message = { type: 'success', text: 'Settings saved successfully!' };
				// Dispatch event so chat components can react
				window.dispatchEvent(new CustomEvent('settingsUpdated', { detail: { chatLayout, avatarStyle, textCleanupEnabled, autoWrapActions, sceneRecallPercent, anonymousStrangers, approachStartsChat, sceneStageChat, hackImages, lensImages, worldSidebarEnabled, autoWorldStateEnabled, autoWorldStateMinMessages, autoWorldStateMaxMessages, textImageCooldown, textMoneyCooldown, textReactionCooldown, textThoughtFrequency, textMoodFrequency, textsPerDay, strangerTextShare } }));
			} else {
				const data = await res.json();
				message = { type: 'error', text: data.error || 'Failed to save settings' };
			}
		} catch (err) {
			message = { type: 'error', text: 'Failed to save settings' };
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>General Settings | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/general-settings">
	<div class="h-full overflow-y-auto">
		<div class="max-w-5xl mx-auto px-8 py-8">
			<!-- Header -->
			<div class="mb-8">
				<h1 class="text-3xl font-bold text-[var(--text-primary)]">General Settings</h1>
				<p class="text-[var(--text-secondary)] mt-2">Configure application preferences</p>
			</div>

			<!-- Messages -->
			{#if message}
				<div
					class="mb-6 p-4 rounded-xl {message.type === 'success'
						? 'bg-[var(--success)]/10 border border-[var(--success)]/30 text-[var(--success)]'
						: 'bg-[var(--error)]/10 border border-[var(--error)]/30 text-[var(--error)]'}"
				>
					{message.text}
				</div>
			{/if}

			<!-- Settings Content -->
			<div class="bg-[var(--bg-secondary)] rounded-xl border border-[var(--border-primary)] p-6">
				{#if loading}
					<div class="text-center py-12 text-[var(--text-muted)]">
						<div class="w-8 h-8 border-2 border-[var(--accent-primary)] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
						<p>Loading settings...</p>
					</div>
				{:else}
					<div class="space-y-8">
						<!-- Chat Layout Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Chat Layout</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								Choose how messages are displayed in conversations
							</p>

							<div class="grid grid-cols-2 gap-4">
								<!-- Bubbles Option -->
								<button
									type="button"
									onclick={() => chatLayout = 'bubbles'}
									class="relative p-4 rounded-xl border-2 transition-all {chatLayout === 'bubbles'
										? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
										: 'border-[var(--border-primary)] hover:border-[var(--border-secondary)]'}"
								>
									{#if chatLayout === 'bubbles'}
										<div class="absolute top-3 right-3">
											<svg class="w-5 h-5 text-[var(--accent-primary)]" fill="currentColor" viewBox="0 0 20 20">
												<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
											</svg>
										</div>
									{/if}
									<!-- Preview: Bubble style -->
									<div class="mb-4 p-3 bg-[var(--bg-primary)] rounded-lg">
										<div class="space-y-2">
											<div class="flex justify-start">
												<div class="w-3/4 h-4 bg-[var(--accent-secondary)]/30 rounded-full"></div>
											</div>
											<div class="flex justify-end">
												<div class="w-2/3 h-4 bg-[var(--accent-primary)]/30 rounded-full"></div>
											</div>
											<div class="flex justify-start">
												<div class="w-1/2 h-4 bg-[var(--accent-secondary)]/30 rounded-full"></div>
											</div>
										</div>
									</div>
									<div class="text-left">
										<p class="font-medium text-[var(--text-primary)]">Chat App</p>
										<p class="text-xs text-[var(--text-muted)] mt-1">
											Bubble style with AI on left, user on right
										</p>
									</div>
								</button>

								<!-- Discord Option -->
								<button
									type="button"
									onclick={() => chatLayout = 'discord'}
									class="relative p-4 rounded-xl border-2 transition-all {chatLayout === 'discord'
										? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
										: 'border-[var(--border-primary)] hover:border-[var(--border-secondary)]'}"
								>
									{#if chatLayout === 'discord'}
										<div class="absolute top-3 right-3">
											<svg class="w-5 h-5 text-[var(--accent-primary)]" fill="currentColor" viewBox="0 0 20 20">
												<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
											</svg>
										</div>
									{/if}
									<!-- Preview: Discord style with avatars -->
									<div class="mb-4 p-3 bg-[var(--bg-primary)] rounded-lg">
										<div class="space-y-2">
											<!-- Message row 1 -->
											<div class="flex items-start gap-2">
												<div class="w-4 h-4 rounded-full bg-[var(--accent-secondary)]/40 flex-shrink-0"></div>
												<div class="flex-1">
													<div class="w-1/4 h-2 bg-[var(--accent-secondary)]/50 rounded mb-1"></div>
													<div class="w-full h-3 bg-[var(--text-muted)]/20 rounded"></div>
												</div>
											</div>
											<!-- Message row 2 -->
											<div class="flex items-start gap-2">
												<div class="w-4 h-4 rounded-full bg-[var(--accent-primary)]/40 flex-shrink-0"></div>
												<div class="flex-1">
													<div class="w-1/4 h-2 bg-[var(--accent-primary)]/50 rounded mb-1"></div>
													<div class="w-3/4 h-3 bg-[var(--text-muted)]/20 rounded"></div>
												</div>
											</div>
											<!-- Message row 3 -->
											<div class="flex items-start gap-2">
												<div class="w-4 h-4 rounded-full bg-[var(--accent-secondary)]/40 flex-shrink-0"></div>
												<div class="flex-1">
													<div class="w-1/4 h-2 bg-[var(--accent-secondary)]/50 rounded mb-1"></div>
													<div class="w-2/3 h-3 bg-[var(--text-muted)]/20 rounded"></div>
												</div>
											</div>
										</div>
									</div>
									<div class="text-left">
										<p class="font-medium text-[var(--text-primary)]">Discord</p>
										<p class="text-xs text-[var(--text-muted)] mt-1">
											Full-width rows with avatars and timestamps
										</p>
									</div>
								</button>
							</div>
						</div>

						<!-- Avatar Style Section (only show for Discord layout) -->
						{#if chatLayout === 'discord'}
							<div>
								<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Avatar Style</h2>
								<p class="text-sm text-[var(--text-muted)] mb-4">
									Choose the shape of avatars in Discord layout
								</p>

								<div class="grid grid-cols-2 gap-4">
									<!-- Circle Option -->
									<button
										type="button"
										onclick={() => avatarStyle = 'circle'}
										class="relative p-4 rounded-xl border-2 transition-all {avatarStyle === 'circle'
											? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
											: 'border-[var(--border-primary)] hover:border-[var(--border-secondary)]'}"
									>
										{#if avatarStyle === 'circle'}
											<div class="absolute top-3 right-3">
												<svg class="w-5 h-5 text-[var(--accent-primary)]" fill="currentColor" viewBox="0 0 20 20">
													<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
												</svg>
											</div>
										{/if}
										<!-- Preview: Circle avatar -->
										<div class="mb-4 flex justify-center">
											<div class="w-12 h-12 rounded-full bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)]"></div>
										</div>
										<div class="text-left">
											<p class="font-medium text-[var(--text-primary)]">Circle</p>
											<p class="text-xs text-[var(--text-muted)] mt-1">
												Round avatars like Discord
											</p>
										</div>
									</button>

									<!-- Rounded Square Option -->
									<button
										type="button"
										onclick={() => avatarStyle = 'rounded'}
										class="relative p-4 rounded-xl border-2 transition-all {avatarStyle === 'rounded'
											? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/10'
											: 'border-[var(--border-primary)] hover:border-[var(--border-secondary)]'}"
									>
										{#if avatarStyle === 'rounded'}
											<div class="absolute top-3 right-3">
												<svg class="w-5 h-5 text-[var(--accent-primary)]" fill="currentColor" viewBox="0 0 20 20">
													<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
												</svg>
											</div>
										{/if}
										<!-- Preview: Rounded square avatar -->
										<div class="mb-4 flex justify-center">
											<div class="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)]"></div>
										</div>
										<div class="text-left">
											<p class="font-medium text-[var(--text-primary)]">Rounded Square</p>
											<p class="text-xs text-[var(--text-muted)] mt-1">
												Rounded corners like the sidebar
											</p>
										</div>
									</button>
								</div>
							</div>
						{/if}

						<!-- Text Processing Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Text Processing</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								Configure how message text is processed and displayed
							</p>

							<div class="space-y-3">
								<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
									<div>
										<p class="font-medium text-[var(--text-primary)]">Text Cleanup</p>
										<p class="text-sm text-[var(--text-muted)] mt-1">
											Normalize quotes and balance asterisks for consistent RP formatting
										</p>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={textCleanupEnabled}
										aria-label="Toggle text cleanup"
										onclick={() => textCleanupEnabled = !textCleanupEnabled}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {textCleanupEnabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {textCleanupEnabled ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
								</label>

								<!-- Nested option: Auto-wrap actions (only visible when text cleanup is enabled) -->
								{#if textCleanupEnabled}
									<label class="flex items-center justify-between p-4 ml-6 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer bg-[var(--bg-primary)]/50">
										<div>
											<p class="font-medium text-[var(--text-primary)]">Auto-wrap Plain Text</p>
											<p class="text-sm text-[var(--text-muted)] mt-1">
												Wrap text that isn't in quotes or asterisks with *asterisks*
											</p>
										</div>
										<button
											type="button"
											role="switch"
											aria-checked={autoWrapActions}
											aria-label="Toggle auto-wrap plain text"
											onclick={() => autoWrapActions = !autoWrapActions}
											class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {autoWrapActions ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
										>
											<span
												class="inline-block h-4 w-4 transform rounded-full transition-transform {autoWrapActions ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
											></span>
										</button>
									</label>
								{/if}
							</div>
						</div>

						<!-- Encounters Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Encounters</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								How people you run into around the city are shown
							</p>

							<div class="space-y-3">
								<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
									<div>
										<p class="font-medium text-[var(--text-primary)]">Anonymous Strangers</p>
										<p class="text-sm text-[var(--text-muted)] mt-1">
											Hide a character's name until you've engaged them once in this life
										</p>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={anonymousStrangers}
										aria-label="Toggle anonymous strangers"
										onclick={() => anonymousStrangers = !anonymousStrangers}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {anonymousStrangers ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {anonymousStrangers ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
								</label>

								<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
									<div>
										<p class="font-medium text-[var(--text-primary)]">Pulled Into Conversation</p>
										<p class="text-sm text-[var(--text-muted)] mt-1">
											When someone comes over to you, the chat opens straight away instead of offering Engage or Ignore
										</p>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={approachStartsChat}
										aria-label="Toggle pulled into conversation"
										onclick={() => approachStartsChat = !approachStartsChat}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {approachStartsChat ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {approachStartsChat ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
								</label>

								<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
									<div>
										<p class="font-medium text-[var(--text-primary)]">Scene Stage</p>
										<p class="text-sm text-[var(--text-muted)] mt-1">
											Encounter chats show the place behind the conversation. Off gives the plain chat
										</p>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={sceneStageChat}
										aria-label="Toggle scene stage"
										onclick={() => sceneStageChat = !sceneStageChat}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {sceneStageChat ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {sceneStageChat ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
								</label>
							</div>
						</div>

						<!-- World Panel Section (ported from Tenants' World Sidebar) -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">World Panel</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								A panel in encounter chats with how the character is right now: mood,
								a passing thought, where they are, what they're wearing
							</p>

							<div class="space-y-4">
								<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
									<div>
										<p class="font-medium text-[var(--text-primary)]">Show World Panel</p>
										<p class="text-sm text-[var(--text-muted)] mt-1">
											Written by the Content LLM when you open an encounter, and whenever you
											press refresh. Scene actions and the impersonate tones see it too, as {'{{world}}'}
										</p>
									</div>
									<button
										type="button"
										role="switch"
										aria-checked={worldSidebarEnabled}
										aria-label="Toggle world panel"
										onclick={() => worldSidebarEnabled = !worldSidebarEnabled}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {worldSidebarEnabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {worldSidebarEnabled ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
								</label>

								{#if worldSidebarEnabled}
									<label class="flex items-center justify-between p-4 ml-6 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
										<div>
											<p class="font-medium text-[var(--text-primary)]">Refresh Automatically</p>
											<p class="text-sm text-[var(--text-muted)] mt-1">
												Rewrite it every few messages as the conversation goes on
											</p>
										</div>
										<button
										type="button"
										role="switch"
										aria-checked={autoWorldStateEnabled}
										aria-label="Toggle automatic world refresh"
										onclick={() => autoWorldStateEnabled = !autoWorldStateEnabled}
										class="relative inline-flex h-6 w-11 items-center rounded-full transition-colors {autoWorldStateEnabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
									>
										<span
											class="inline-block h-4 w-4 transform rounded-full transition-transform {autoWorldStateEnabled ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
										></span>
									</button>
									</label>

									{#if autoWorldStateEnabled}
										<div class="ml-12 p-4 rounded-xl border border-[var(--border-primary)]">
											<p class="font-medium text-[var(--text-primary)] mb-1">How Often</p>
											<p class="text-sm text-[var(--text-muted)] mb-4">
												After a random number of their replies in this range
											</p>
											<div class="flex items-center gap-4">
												<label class="flex-1">
													<span class="text-sm text-[var(--text-secondary)] mb-1 block">Minimum</span>
													<input
														type="number"
														min="1"
														bind:value={autoWorldStateMinMessages}
														onchange={() => {
															if (autoWorldStateMinMessages > autoWorldStateMaxMessages) autoWorldStateMaxMessages = autoWorldStateMinMessages;
														}}
														class="w-full bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
													/>
												</label>
												<span class="text-[var(--text-muted)] pt-6">to</span>
												<label class="flex-1">
													<span class="text-sm text-[var(--text-secondary)] mb-1 block">Maximum</span>
													<input
														type="number"
														min="1"
														bind:value={autoWorldStateMaxMessages}
														onchange={() => {
															if (autoWorldStateMaxMessages < autoWorldStateMinMessages) autoWorldStateMinMessages = autoWorldStateMaxMessages;
														}}
														class="w-full bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
													/>
												</label>
												<span class="text-[var(--text-muted)] pt-6">replies</span>
											</div>
										</div>
									{/if}
								{/if}
							</div>
						</div>

						<!-- Scene Memory Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Scene Memory</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								How much of the chat context window is spent reminding characters what
								happened in earlier encounters
							</p>

							<div class="space-y-4">
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<div class="flex items-center justify-between gap-4 mb-2">
										<div>
											<p class="font-medium text-[var(--text-primary)]">Recall budget</p>
											<p class="text-sm text-[var(--text-muted)] mt-1">
												A share of the context window, so it scales when you change model.
												Older encounters drop off first; the most recent is always kept.
											</p>
										</div>
										<span
											class="text-lg font-semibold text-[var(--accent-primary)] tabular-nums flex-shrink-0"
										>
											{sceneRecallPercent}%
										</span>
									</div>
									<input
										type="range"
										min="0"
										max="90"
										step="5"
										bind:value={sceneRecallPercent}
										aria-label="Scene recall budget as a percentage of context window"
										class="w-full accent-[var(--accent-primary)]"
									/>
									<div class="flex justify-between text-xs text-[var(--text-muted)] mt-1">
										<span>Off</span>
										<span>90%</span>
									</div>
									{#if sceneRecallPercent === 0}
										<p class="text-xs text-[var(--warning)] mt-2">
											Characters will not remember anything from earlier encounters.
										</p>
									{:else if sceneRecallPercent >= 60}
										<p class="text-xs text-[var(--warning)] mt-2">
											Leaves little room for the character card and the conversation itself.
										</p>
									{/if}
								</div>
							</div>
						</div>

						<!-- Phone Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Phone</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">
								Before someone texts back, the Decision LLM decides whether they react to your
								text and whether a photo goes with the reply, and now and then what they're
								really thinking, and their mood, goal and state. Only characters with Image Tags
								(profile, Edit Image) send photos.
							</p>

							<div class="space-y-4">
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Texts Out of the Blue</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										How many texts you get out of the blue in a game day, on average, from
										people in your phone and strangers together. Someone in your phone may
										bring up a time you met. 0 turns it off.
									</p>
									<label class="flex items-center gap-4">
										<input
											type="number"
											min="0"
											step="0.5"
											bind:value={textsPerDay}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">a day</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Texts From Strangers</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										How many of those come from a number you don't have: someone who got the
										wrong number (and might become someone you know), or a scammer after your
										money. 0 means only people in your phone.
									</p>
									<label class="flex items-center gap-4">
										<input
											type="number"
											min="0"
											max="100"
											step="1"
											bind:value={strangerTextShare}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">%</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Replies Between Photos</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										The fewest replies after a photo before they can send another. 0 lets the
										Decision LLM send one whenever it likes.
									</p>
									<label class="flex items-center gap-4">
										<input
											type="number"
											min="0"
											step="1"
											bind:value={textImageCooldown}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">replies</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Replies Between Money</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										The fewest replies after they send or ask for money before they can again. 0
										leaves it to the Decision LLM.
									</p>
									<label class="flex items-center gap-4">
										<input
											type="number"
											min="0"
											step="1"
											bind:value={textMoneyCooldown}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">replies</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Texts Between Reactions</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										The fewest of your texts after a reaction before they can react again. 0 leaves
										it to the Decision LLM.
									</p>
									<label class="flex items-center gap-4">
										<input
											type="number"
											min="0"
											step="1"
											bind:value={textReactionCooldown}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">texts</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Thought Frequency</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										Every this many replies, their private thought shows over their picture for a
										few seconds. Never saved. 0 turns thoughts off.
									</p>
									<label class="flex items-center gap-4">
										<span class="text-[var(--text-muted)]">Every</span>
										<input
											type="number"
											min="0"
											step="1"
											bind:value={textThoughtFrequency}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">replies</span>
									</label>
								</div>
								<div class="p-4 rounded-xl border border-[var(--border-primary)]">
									<p class="font-medium text-[var(--text-primary)] mb-1">Mood Refresh</p>
									<p class="text-sm text-[var(--text-muted)] mb-4">
										Their mood, goal and state (drunk, at work, at the gym…) are decided again every
										this many replies, and always after time passes. 0 only after time passes.
									</p>
									<label class="flex items-center gap-4">
										<span class="text-[var(--text-muted)]">Every</span>
										<input
											type="number"
											min="0"
											step="1"
											bind:value={textMoodFrequency}
											class="w-32 bg-[var(--bg-tertiary)] text-[var(--text-primary)] rounded-lg border border-[var(--border-primary)] px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]"
										/>
										<span class="text-[var(--text-muted)]">replies</span>
									</label>
								</div>
							</div>
						</div>

						<!-- Lens Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Lens</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">What people post on Lens</p>

							<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
								<div>
									<p class="font-medium text-[var(--text-primary)]">Lens Photos</p>
									<p class="text-sm text-[var(--text-muted)] mt-1">
										Photo posts show the character instead of the place, made with the Image LLM and
										Stable Diffusion. Only characters with Image Tags (profile, Edit Image) have them
									</p>
								</div>
								<button
									type="button"
									role="switch"
									aria-checked={lensImages}
									aria-label="Toggle Lens photos"
									onclick={() => lensImages = !lensImages}
									class="relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors {lensImages ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
								>
									<span
										class="inline-block h-4 w-4 transform rounded-full transition-transform {lensImages ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
									></span>
								</button>
							</label>
						</div>

						<!-- Hacking Section -->
						<div>
							<h2 class="text-lg font-semibold text-[var(--text-primary)] mb-4">Hacking</h2>
							<p class="text-sm text-[var(--text-muted)] mb-4">What you find on people's machines in Blackout</p>

							<label class="flex items-center justify-between p-4 rounded-xl border border-[var(--border-primary)] hover:border-[var(--border-secondary)] transition cursor-pointer">
								<div>
									<p class="font-medium text-[var(--text-primary)]">Stolen Photos</p>
									<p class="text-sm text-[var(--text-muted)] mt-1">
										Some of the private files are photos, made with the Image LLM and Stable
										Diffusion. Only characters with Image Tags (profile, Edit Image) have them
									</p>
								</div>
								<button
									type="button"
									role="switch"
									aria-checked={hackImages}
									aria-label="Toggle stolen photos"
									onclick={() => hackImages = !hackImages}
									class="relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors {hackImages ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-tertiary)]'}"
								>
									<span
										class="inline-block h-4 w-4 transform rounded-full transition-transform {hackImages ? 'translate-x-6 bg-[var(--on-accent)]' : 'translate-x-1 bg-[var(--text-primary)]'}"
									></span>
								</button>
							</label>
						</div>

						<!-- Save Button -->
						<div class="pt-4 border-t border-[var(--border-primary)]">
							<button
								onclick={saveSettings}
								disabled={saving}
								class="px-6 py-2.5 bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[var(--on-accent)] font-medium rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
							>
								{#if saving}
									<span class="flex items-center gap-2">
										<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
										Saving...
									</span>
								{:else}
									Save Changes
								{/if}
							</button>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>
</MainLayout>
