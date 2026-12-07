<script lang="ts">
	import type { PageData } from './$types';
	import type { Message } from '$lib/server/db/schema';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import ChatInput from '$lib/components/chat/ChatInput.svelte';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { minutesBetween, phaseAt, TEXT_GAP_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { tick } from 'svelte';
	import { stickToBottom } from '$lib/components/chat/stickToBottom';

	let { data }: { data: PageData } = $props();

	const character = data.character;
	let messages = $state<Message[]>(data.messages as Message[]);
	let clock = $state(data.game);
	let sending = $state(false);
	let error = $state<string | null>(null);
	let scroller = $state<HTMLDivElement | null>(null);

	type Moment = { day: number; hour: number; minute: number };
	type Row =
		| { kind: 'time'; key: string; at: Moment }
		| { kind: 'bubble'; key: string; mine: boolean; text: string };

	function sentAt(m: Message): Moment | null {
		return m.sentDay !== null && m.sentHour !== null && m.sentMinute !== null
			? { day: m.sentDay, hour: m.sentHour, minute: m.sentMinute }
			: null;
	}

	// Each line of a text arrives as its own bubble, the way people send a few
	// texts in a row; a time line where the thread picks up after a gap.
	let rows = $derived.by(() => {
		const out: Row[] = [];
		let last: Moment | null = null;
		for (const m of messages) {
			const at = sentAt(m);
			if (at && (!last || minutesBetween(last, at) >= TEXT_GAP_MINUTES)) {
				out.push({ kind: 'time', key: `t${m.id}`, at });
			}
			if (at) last = at;
			m.content
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean)
				.forEach((text, i) => out.push({ kind: 'bubble', key: `${m.id}-${i}`, mine: m.role === 'user', text }));
		}
		return out;
	});

	async function scrollToBottom() {
		await tick();
		scroller?.scrollTo({ top: scroller.scrollHeight });
	}
	scrollToBottom();

	async function send(text: string) {
		if (sending || data.inEncounter) return;
		sending = true;
		error = null;
		// Shown at once; replaced by the server's thread when the reply is in
		const before = messages;
		messages = [
			...messages,
			{
				id: -1,
				conversationId: 0,
				role: 'user',
				content: text,
				swipes: null,
				currentSwipe: 0,
				senderName: null,
				senderAvatar: null,
				reasoning: null,
				sentDay: clock.day,
				sentHour: clock.hour,
				sentMinute: clock.minute,
				createdAt: new Date()
			}
		];
		scrollToBottom();
		try {
			const response = await fetch(`/api/phone/${character.id}/send`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: text })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to send';
				// A failed reply still sent your text (it's saved); anything else didn't
				if (response.status !== 502) messages = before;
				return;
			}
			messages = result.messages;
			clock = { day: result.game.day, hour: result.game.hour, minute: result.game.minute };
			// The sidebar's Phone view shows the latest text
			window.dispatchEvent(new Event('contactsUpdated'));
		} catch (err) {
			console.error('Failed to send text:', err);
			error = 'Failed to send';
			messages = before;
		} finally {
			sending = false;
			scrollToBottom();
		}
	}
</script>

<MainLayout user={data.user} currentPath="/phone/{character.id}">
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<div class="flex items-center gap-10 flex-wrap px-6 py-4 border-b border-[var(--border-primary)]">
			<div class="flex items-center gap-4 min-w-0">
				<a
					href="/city"
					aria-label="Back to the city"
					class="p-3 bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-xl hover:bg-[var(--border-primary)] transition flex-shrink-0"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
					</svg>
				</a>
				{#if character.image}
					<img src={character.image} alt={character.name} class="w-11 h-11 rounded-full object-cover flex-shrink-0" />
				{:else}
					<div
						class="w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center bg-gradient-to-br from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] font-semibold"
					>
						{character.name.charAt(0).toUpperCase()}
					</div>
				{/if}
				<div class="min-w-0">
					<h1 class="text-2xl font-bold text-[var(--text-primary)] leading-tight truncate">{character.name}</h1>
					<p class="text-sm text-[var(--text-muted)]">{sending ? 'typing…' : 'Texting'}</p>
				</div>
			</div>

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

		{#if data.inEncounter}
			<div
				class="mx-6 mt-4 p-4 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-sm"
			>
				You're talking to someone in person. Finish that conversation before you text.
			</div>
		{/if}

		{#if error}
			<div
				class="mx-6 mt-4 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--bg-secondary)] text-[var(--error)] text-sm"
			>
				{error}
			</div>
		{/if}

		<div bind:this={scroller} use:stickToBottom class="flex-1 min-h-0 overflow-y-auto">
			<div class="max-w-3xl mx-auto px-6 py-6 flex flex-col gap-1.5">
				{#if rows.length === 0}
					<p class="text-center text-sm text-[var(--text-muted)] py-16">
						No texts yet. Say hi to {character.name}.
					</p>
				{/if}
				{#each rows as row (row.key)}
					{#if row.kind === 'time'}
						<p class="text-center text-xs text-[var(--text-muted)] mt-4 mb-1">
							{weekdayLabel(row.at.day)},
							<span class="tabular-nums {PHASE_TEXT[phaseAt(row.at.hour).id]}">{timeLabel(row.at.hour, row.at.minute)}</span>
						</p>
					{:else}
						<div class="flex {row.mine ? 'justify-end' : 'justify-start'}">
							<p
								class="max-w-[75%] px-4 py-2 rounded-2xl whitespace-pre-wrap break-words {row.mine
									? 'bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] rounded-br-md'
									: 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-primary)] rounded-bl-md'}"
							>
								{row.text}
							</p>
						</div>
					{/if}
				{/each}
				{#if sending}
					<div class="flex justify-start">
						<p
							class="px-4 py-2 rounded-2xl rounded-bl-md bg-[var(--bg-tertiary)] border border-[var(--border-primary)] text-[var(--text-muted)]"
						>
							…
						</p>
					</div>
				{/if}
			</div>
		</div>

		<div class="max-w-3xl w-full mx-auto">
			<ChatInput
				disabled={sending || data.inEncounter}
				hasAssistantMessages={false}
				impersonating={false}
				generatingImage={false}
				onSend={send}
			/>
		</div>
	</div>
</MainLayout>
