<script lang="ts">
	import type { PageData } from './$types';
	import type { Message } from '$lib/server/db/schema';
	import { goto } from '$app/navigation';
	import { onMount, onDestroy } from 'svelte';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import ChatMessages from '$lib/components/chat/ChatMessages.svelte';
	import ChatInput from '$lib/components/chat/ChatInput.svelte';
	import type { ImpersonateStyle } from '$lib/types/chat';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { getLocation, sceneImage } from '$lib/game/city';
	import {
		initSocket,
		joinConversation,
		leaveConversation,
		onNewMessage,
		onTyping,
		removeAllListeners
	} from '$lib/stores/socket';

	let { data }: { data: PageData } = $props();

	// Seeded from the load, then owned by the page: sends and socket events
	// update them without a reload.
	// svelte-ignore state_referenced_locally
	let messages = $state<Message[]>(data.messages as Message[]);
	// svelte-ignore state_referenced_locally
	let clock = $state({ day: data.game.day, hour: data.game.hour, minute: data.game.minute });

	let character = $derived(data.character);
	let sending = $state(false);
	let impersonating = $state(false);
	let chatInput: ChatInput | undefined = $state();
	let regenerating = $state(false);
	let leaving = $state(false);
	let isTyping = $state(false);
	let error = $state<string | null>(null);
	let chatLayout = $state<'bubbles' | 'discord'>('bubbles');
	let avatarStyle = $state<'circle' | 'rounded'>('circle');
	let textCleanupEnabled = $state(true);
	let autoWrapActions = $state(false);
	let userAvatar = $state<string | null>(null);
	let userName = $state<string | null>(null);
	let chatMessages: ChatMessages;

	let hasAssistantMessages = $derived(messages.some((m) => m.role === 'assistant'));

	// Scene Stage (General settings): the place's art behind the conversation,
	// at the phase the clock is in, so it changes as the chat moves time on.
	// Off gives the plain chat.
	let stage = $derived(data.user.sceneStageChat);
	let sceneSrc = $derived(sceneImage(getLocation(data.locationId), clock.hour));

	onMount(() => {
		initSocket();
		joinConversation(data.conversationId);
		loadSettings();

		onNewMessage((message: Message) => {
			if (!messages.find((m) => m.id === message.id)) {
				messages = [...messages, message];
				setTimeout(() => chatMessages?.scrollToBottom(), 100);
			}
		});

		onTyping((typing: boolean) => {
			isTyping = typing;
			if (typing) setTimeout(() => chatMessages?.scrollToBottom(), 100);
		});

		setTimeout(() => chatMessages?.scrollToBottom(), 100);
	});

	onDestroy(() => {
		leaveConversation(data.conversationId);
		removeAllListeners();
	});

	async function loadSettings() {
		try {
			const response = await fetch('/api/settings');
			if (response.ok) {
				const result = await response.json();
				chatLayout = result.chatLayout || 'bubbles';
				avatarStyle = result.avatarStyle || 'circle';
				textCleanupEnabled = result.textCleanupEnabled ?? true;
				autoWrapActions = result.autoWrapActions ?? false;
				userAvatar = result.userAvatar || null;
				userName = result.userName || null;
			}
		} catch (err) {
			console.error('Failed to load settings:', err);
		}
	}

	async function sendMessage(text: string) {
		if (sending || !data.isLive) return;
		sending = true;
		error = null;
		try {
			const response = await fetch(`/api/scenes/${data.conversationId}/send`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: text })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to send message';
				return;
			}
			messages = result.messages;
			clock = { day: result.game.day, hour: result.game.hour, minute: result.game.minute };
			setTimeout(() => chatMessages?.scrollToBottom(), 100);
		} catch (err) {
			console.error('Failed to send message:', err);
			error = 'Failed to send message';
		} finally {
			sending = false;
		}
	}

	// Your next line, written for you in a tone. Goes into the input for review;
	// never sent, and takes no time.
	async function impersonate(style: ImpersonateStyle) {
		if (sending || impersonating) return;
		impersonating = true;
		error = null;
		try {
			const response = await fetch(`/api/scenes/${data.conversationId}/impersonate`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ style })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to impersonate';
				return;
			}
			chatInput?.setInput(result.content);
		} catch {
			error = 'Failed to impersonate';
		} finally {
			impersonating = false;
		}
	}

	async function leave() {
		if (leaving) return;
		leaving = true;
		try {
			const response = await fetch(`/api/scenes/${data.conversationId}/leave`, { method: 'POST' });
			if (!response.ok) {
				const result = await response.json().catch(() => ({}));
				error = result.error || 'Failed to leave';
				return;
			}
			await goto('/city', { invalidateAll: true });
		} finally {
			leaving = false;
		}
	}

	// Message tools, as in the library chat. Regenerating is a reroll of the
	// same moment, so it doesn't move the clock — only saying something does.

	function getSwipes(message: Message): string[] {
		if (!message.swipes) return [message.content];
		try {
			const swipes = JSON.parse(message.swipes);
			return Array.isArray(swipes) ? swipes : [message.content];
		} catch {
			return [message.content];
		}
	}

	async function swipeMessage(messageId: number, direction: 'left' | 'right') {
		const messageIndex = messages.findIndex((m) => m.id === messageId);
		if (messageIndex === -1) return;
		const message = messages[messageIndex];
		const swipes = getSwipes(message);
		const currentIndex = message.currentSwipe ?? 0;

		if (direction === 'right') {
			if (currentIndex + 1 < swipes.length) {
				await updateSwipeIndex(messageIndex, message, swipes, currentIndex + 1);
			} else if (data.isLive) {
				await regenerateMessage(messageId);
			}
		} else {
			const newIndex = currentIndex - 1 < 0 ? swipes.length - 1 : currentIndex - 1;
			await updateSwipeIndex(messageIndex, message, swipes, newIndex);
		}
	}

	async function updateSwipeIndex(messageIndex: number, message: Message, swipes: string[], newIndex: number) {
		const response = await fetch(`/api/chat/messages/${message.id}/swipe`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ swipeIndex: newIndex })
		});
		if (response.ok) {
			messages[messageIndex] = { ...message, content: swipes[newIndex], currentSwipe: newIndex };
			messages = [...messages];
		}
	}

	async function regenerateMessage(messageId: number) {
		const messageIndex = messages.findIndex((m) => m.id === messageId);
		if (messageIndex === -1) return;
		regenerating = true;
		try {
			const response = await fetch(`/api/chat/messages/${messageId}/regenerate`, { method: 'POST' });
			if (!response.ok) {
				error = 'Failed to regenerate message';
				return;
			}
			const result = await response.json();
			const message = messages[messageIndex];
			const swipes = getSwipes(message);
			swipes.push(result.content);
			messages[messageIndex] = {
				...message,
				content: result.content,
				swipes: JSON.stringify(swipes),
				currentSwipe: swipes.length - 1
			};
			messages = [...messages];
		} finally {
			regenerating = false;
		}
	}

	async function regenerateLastMessage() {
		const last = [...messages].reverse().find((m) => m.role === 'assistant');
		if (!last) return;
		const index = messages.findIndex((m) => m.id === last.id);
		const before = messages;
		messages = messages.slice(0, index);
		const response = await fetch(`/api/chat/messages/${last.id}/regenerate-fresh`, { method: 'POST' });
		if (!response.ok) {
			messages = before;
			error = 'Failed to regenerate message';
		}
		// The new message arrives via Socket.IO.
	}

	async function deleteMessageAndBelow(messageId: number, messageIndex: number) {
		const below = messages.length - messageIndex - 1;
		if (!confirm(`Delete this message${below > 0 ? ` and ${below} message(s) below it` : ''}?`)) return;
		const response = await fetch(`/api/chat/messages/${messageId}/delete`, { method: 'DELETE' });
		if (response.ok) {
			messages = messages.slice(0, messageIndex);
		} else {
			error = 'Failed to delete messages';
		}
	}

	async function saveMessageEdit(messageId: number, messageIndex: number, content: string) {
		const response = await fetch(`/api/chat/messages/${messageId}/edit`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ content })
		});
		if (response.ok) {
			const result = await response.json();
			messages[messageIndex] = result.message;
			messages = [...messages];
		} else {
			error = 'Failed to save edit';
		}
	}
</script>

<svelte:head>
	<title>{character.name} · {data.placeName} | Living Life</title>
</svelte:head>

<MainLayout user={data.user} currentPath="/city">
	<div class="relative h-full flex flex-col bg-[var(--bg-primary)] overflow-hidden">
		{#if stage}
			<!-- Keyed so a missing image (a location without art yet) only hides itself. -->
			{#key sceneSrc}
				<img
					src={sceneSrc}
					alt=""
					class="absolute inset-0 w-full h-full object-cover"
					onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
				/>
			{/key}
			<div class="absolute inset-0 bg-[var(--bg-primary)]/20"></div>
		{/if}

		<!-- Header, as in the city view: back, where and who, the action, the clock.
		     On the stage it's shaded over the art instead of ruled off. -->
		<div
			class="relative flex items-center gap-10 flex-wrap px-6 py-4 {stage
				? 'pb-10 bg-gradient-to-b from-[var(--bg-primary)]/90 via-[var(--bg-primary)]/60 to-transparent'
				: 'border-b border-[var(--border-primary)]'}"
		>
			<div class="flex items-center gap-4 min-w-0">
				<a
					href="/city"
					aria-label="Back to the city"
					title="Back to the city — you can come back to this conversation until time moves on"
					class="p-3 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] transition flex-shrink-0"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
					</svg>
				</a>
				<div class="min-w-0">
					<h1 class="text-2xl font-bold text-[var(--text-primary)] leading-tight truncate">
						{character.name}
					</h1>
					<p class="text-sm text-[var(--text-muted)] truncate">{data.placeName}</p>
				</div>
			</div>

			{#if data.isLive}
				<button
					onclick={leave}
					disabled={leaving || sending}
					class="px-5 py-2.5 bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-xl font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition whitespace-nowrap"
				>
					{leaving ? 'Leaving…' : 'Leave'}
				</button>
			{/if}

			<div class="flex items-center gap-8">
				<div>
					<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Day {clock.day}</p>
					<p class="text-xl font-semibold text-[var(--text-primary)]">{weekdayLabel(clock.day)}</p>
				</div>
				<div>
					<p class="text-[0.7rem] uppercase tracking-wider {PHASE_TEXT[phaseAt(clock.hour).id]}">{phaseAt(clock.hour).label}</p>
					<p class="text-xl font-semibold tabular-nums {PHASE_TEXT[phaseAt(clock.hour).id]}">
						{timeLabel(clock.hour, clock.minute)}
					</p>
				</div>
			</div>
		</div>

		{#if !data.isLive}
			<div
				class="relative mx-6 mt-4 p-4 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-sm"
			>
				This conversation is over. You can read it, but not add to it.
			</div>
		{/if}

		{#if error}
			<div
				class="relative mx-6 mt-4 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--bg-secondary)] text-[var(--error)] text-sm"
			>
				{error}
			</div>
		{/if}

		<!-- On the stage: three columns, portrait | conversation | open, so the
		     conversation sits in the middle of the screen with the room showing on
		     both sides. The plain chat keeps its row. -->
		<div
			class="relative flex-1 min-h-0 gap-4 p-4 {stage
				? 'grid grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(20rem,1fr)_minmax(0,64rem)_minmax(0,1fr)]'
				: 'flex'}"
		>
			{#if character.imageData}
				<div
					class="relative w-80 flex-shrink-0 rounded-2xl overflow-hidden shadow-2xl border border-[var(--border-primary)] hidden lg:block"
				>
					<img src={character.imageData} alt={character.name} class="w-full h-full object-cover object-center" />
				</div>
			{/if}

			<!-- On the stage the conversation sits on a dark glass panel over the art,
			     always in the middle column (even with no portrait beside it). -->
			<div
				class="min-w-0 flex {stage
					? 'min-h-0 lg:col-start-2 rounded-2xl bg-[var(--bg-primary)]/75 backdrop-blur-md border border-[var(--border-primary)]'
					: 'flex-1'}"
			>
			<ChatMessages
				bind:this={chatMessages}
				{messages}
				loading={false}
				isTyping={isTyping || sending}
				generating={regenerating}
				charName={character.name}
				userName={userName || data.user?.displayName}
				charAvatar={character.thumbnailData || character.imageData}
				{userAvatar}
				{chatLayout}
				{avatarStyle}
				{textCleanupEnabled}
				{autoWrapActions}
				onSwipe={swipeMessage}
				onSaveEdit={saveMessageEdit}
				onDelete={deleteMessageAndBelow}
			/>
			</div>
		</div>

		{#if data.isLive}
			<div class="relative">
			<ChatInput
				bind:this={chatInput}
				disabled={sending || regenerating || leaving || impersonating}
				{hasAssistantMessages}
				{impersonating}
				generatingImage={false}
				onSend={sendMessage}
				onRegenerate={regenerateLastMessage}
				onImpersonate={impersonate}
				translucent={stage}
			/>
			</div>
		{/if}
	</div>
</MainLayout>
