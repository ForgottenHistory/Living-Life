<script lang="ts">
	import type { PageData } from '../../../routes/phone/[characterId]/$types';
	import { goto, invalidateAll } from '$app/navigation';
	import type { PaymentView, ThreadMessage as Message } from '$lib/game/payments';
	import TextComposer from './TextComposer.svelte';
	import { relationshipLevel } from '$lib/game/people';
	import { formatMoney } from '$lib/game/money';
	import MeetupModal from '$lib/components/game/MeetupModal.svelte';
	import { meetupLabel, type Meetup } from '$lib/game/meetups';
	import { getLocation, registerPlaces } from '$lib/game/city';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { minutesBetween, phaseAt, TEXT_GAP_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { onDestroy, onMount, tick } from 'svelte';
	import type { ImpersonateStyle } from '$lib/types/chat';
	import { stickToBottom } from '$lib/components/chat/stickToBottom';
	import ChatMessage from '$lib/components/ChatMessage.svelte';
	import { parseSdImage } from '$lib/sdImage';
	import { clearTextRequest, getTextRequest, startTextRequest } from '$lib/stores/textRequests';
	import { getSocket, initSocket, joinConversation, leaveConversation } from '$lib/stores/socket';

	/**
	 * A text thread with someone in your phone: the page at /phone/[characterId],
	 * and the same thread inside the phone (Messages), where it's a narrow column
	 * without the portrait and the Remembered panel.
	 */
	let {
		data,
		embedded = false,
		onRemoved
	}: {
		/** What the page's load returns (the phone fetches the same from /api/phone-app/thread). */
		data: Omit<PageData, 'user'>;
		/** Inside the phone: the phone has the header and the clock. */
		embedded?: boolean;
		/** They've been removed or blocked: the host closes the thread (the page goes back to the city). */
		onRemoved?: () => void;
	} = $props();

	const character = data.character;
	let messages = $state<Message[]>(data.messages as Message[]);
	let clock = $state(data.game);
	let sending = $state(false);
	// After you send, they don't start typing at once: the dots wait PICK_UP_MS
	// (as if they hadn't picked up their phone yet), and once they show, the
	// reply stays behind them for at least MIN_TYPING_MS, even if it came sooner.
	const PICK_UP_MS = { min: 500, max: 1000 };
	const MIN_TYPING_MS = 900;
	let pickedUp = $state(false);
	let error = $state<string | null>(null);
	// A meetup you've agreed in the thread and recorded (Plan a meetup)
	let meetup = $state<Meetup | null>(data.meetup);
	let meetupOpen = $state(false);
	// The modal's mode: a place in the city, or their own place
	let meetupTheirPlace = $state(false);
	let savingMeetup = $state(false);
	function openMeetup(theirPlace: boolean) {
		meetupTheirPlace = theirPlace;
		meetupOpen = true;
	}
	let scroller = $state<HTMLDivElement | null>(null);

	// A favour they've asked by text (peopleService), answered here: yes or
	// no, and after a yes, backing out. Then they text back.
	let favour = $state(data.favour);
	let money = $state(data.money);
	let answering = $state<'yes' | 'no' | null>(null);
	async function answerFavour(yes: boolean) {
		if (busy || !favour) return;
		answering = yes ? 'yes' : 'no';
		error = null;
		let answered = false;
		try {
			const response = await fetch(`/api/phone/${character.id}/favour`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ yes })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to answer';
				return;
			}
			favour = result.favour;
			meetup = result.meetup;
			money = result.game.money;
			if (result.messages) messages = result.messages;
			contactsChanged();
			// A loan took money: the page behind the phone shows it too
			if (embedded) invalidateAll();
			answered = true;
		} catch (err) {
			console.error('Failed to answer the favour:', err);
			error = 'Failed to answer';
		} finally {
			answering = null;
			scrollToBottom();
		}
		// They text back about it (as Generate: a text's minutes)
		if (answered && !data.inEncounter) await send('');
	}

	// Money they've asked for in the chat: sent or not from its card. Then they
	// text back, as with a favour.
	let paying = $state<number | null>(null);
	async function answerPayment(payment: PaymentView, pay: boolean) {
		if (busy) return;
		paying = payment.id;
		error = null;
		let answered = false;
		try {
			const response = await fetch(`/api/phone/${character.id}/payment`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ paymentId: payment.id, pay })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to answer';
				return;
			}
			messages = result.messages;
			money = result.game.money;
			// The page behind the phone shows your money too
			if (embedded) invalidateAll();
			answered = true;
		} catch (err) {
			console.error('Failed to answer the payment:', err);
			error = 'Failed to answer';
		} finally {
			paying = null;
			scrollToBottom();
		}
		if (answered && !data.inEncounter) await send('');
	}

	// Once you've said yes it's a pill at the top, like a planned meetup
	let promise = $derived.by(() => {
		if (favour?.state !== 'accepted') return null;
		if (favour.kind !== 'move' || favour.locationId === null || favour.day === null || favour.hour === null) return "You said you'd come";
		return `Helping them move: ${meetupLabel({ locationId: favour.locationId, day: favour.day, hour: favour.hour }, clock.day)}`;
	});
	function backOut() {
		if (confirm(`Back out? ${character.name} is counting on you.`)) answerFavour(false);
	}

	// Remove from contacts or Block, asked once more before it's done
	let confirming = $state<'remove' | 'block' | null>(null);
	let removing = $state(false);
	async function removeContact(action: 'remove' | 'block') {
		if (removing) return;
		removing = true;
		error = null;
		try {
			const response = await fetch(`/api/phone/${character.id}/${action}`, { method: 'POST' });
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || `Failed to ${action === 'block' ? 'block them' : 'remove the contact'}`;
				return;
			}
			confirming = null;
			window.dispatchEvent(new Event('contactsUpdated'));
			if (onRemoved) onRemoved();
			else await goto('/city');
		} catch {
			error = `Failed to ${action === 'block' ? 'block them' : 'remove the contact'}`;
		} finally {
			removing = false;
		}
	}

	function outOfPhone(node: HTMLElement) {
		if (!embedded) return;
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	// Bubbles: wider and tighter in the phone's narrow column
	let WIDTH = $derived(embedded ? 'max-w-[78%]' : 'max-w-[65%]');
	let PAD = $derived(embedded ? 'px-3.5 py-[0.45rem] text-sm' : 'px-4 py-2.5');

	// Cupid-AI's portrait panel hides; remembered
	let portraitHidden = $state(false);
	// Their texts arrive one at a time, as in Cupid-AI: the first as soon as the
	// reply is in, the rest 0.5-1.5 s apart (Cupid's spacing) with "typing"
	// between. Only new texts of theirs, and only from a send or a reroll.
	let revealing = $state(false);
	let arrived = $state(new Set<number>());
	let alive = true;
	onDestroy(() => (alive = false));

	async function showThread(next: Message[]) {
		const known = new Set(messages.map((m) => m.id));
		const arriving = next.filter((m) => m.role === 'assistant' && !known.has(m.id));
		const paid = next.filter((m) => m.payment && !known.has(m.id));
		arrived = new Set([...arrived, ...arriving.map((m) => m.id), ...paid.map((m) => m.id)]);
		const held = new Set(arriving.slice(1).map((m) => m.id));
		messages = next.filter((m) => !held.has(m.id));
		scrollToBottom();
		if (held.size === 0) return;
		revealing = true;
		try {
			for (const m of arriving.slice(1)) {
				await new Promise((resolve) => setTimeout(resolve, 500 + Math.random() * 1000));
				if (!alive) return;
				held.delete(m.id);
				messages = next.filter((x) => !held.has(x.id));
				scrollToBottom();
			}
		} finally {
			revealing = false;
		}
	}

	// Their reaction to your text comes over the socket before the reply
	// (Cupid-AI's early reaction). While your text is still the unsaved copy
	// (id -1), it goes on your last text.
	function onReaction({ messageId, reaction }: { messageId: number; reaction: string | null }) {
		let index = messages.findIndex((m) => m.id === messageId);
		if (index === -1) index = messages.findLastIndex((m) => m.role === 'user');
		if (index === -1) return;
		messages[index] = { ...messages[index], reaction };
	}

	// Their mood, goal and state, as the decision engine last set them;
	// updated over the socket before the reply
	let status = $state(data.characterStatus);
	function onCharacter(next: { mood: string | null; goal: string | null; state: string | null }) {
		status = next;
	}

	// Their private thought, every few replies (Cupid-AI's): over their picture
	// for 8 seconds, never saved
	let thought = $state<string | null>(null);
	let thoughtTimer: ReturnType<typeof setTimeout> | undefined;
	function onThought({ thought: next }: { thought: string }) {
		thought = next;
		clearTimeout(thoughtTimer);
		thoughtTimer = setTimeout(() => (thought = null), 8000);
	}

	onMount(() => {
		portraitHidden = localStorage.getItem('phonePortraitHidden') === 'true';
		initSocket();
		joinConversation(data.conversationId);
		getSocket()?.on('text-reaction', onReaction);
		getSocket()?.on('text-thought', onThought);
		getSocket()?.on('text-character', onCharacter);
	});
	onDestroy(() => {
		clearTimeout(thoughtTimer);
		getSocket()?.off('text-reaction', onReaction);
		getSocket()?.off('text-thought', onThought);
		getSocket()?.off('text-character', onCharacter);
		leaveConversation(data.conversationId);
	});

	// A reply that was still coming when you left the thread
	const requestKey = `text:${data.conversationId}`;
	onMount(async () => {
		const request = getTextRequest(requestKey);
		if (!request) return;
		// In already: the thread was loaded with it, or just before it
		const waiting = request.outcome === null;
		if (waiting) {
			sending = true;
			pickedUp = true;
			scrollToBottom();
		}
		const { ok, result } = await request.done;
		if (!alive) return;
		clearTextRequest(requestKey, request);
		try {
			if (!ok) {
				error = result.error || 'Failed to send';
				return;
			}
			if (result.problems?.length) error = result.problems.join(' ');
			if (result.game) {
				clock = { day: result.game.day, hour: result.game.hour, minute: result.game.minute };
				money = result.game.money;
			}
			if (waiting) await showThread(result.messages);
			// Only if it's newer than what was loaded
			else if ((result.messages.at(-1)?.id ?? 0) > (messages.at(-1)?.id ?? 0)) messages = result.messages;
		} finally {
			if (waiting) sending = false;
			scrollToBottom();
		}
	});
	function togglePortrait() {
		portraitHidden = !portraitHidden;
		localStorage.setItem('phonePortraitHidden', String(portraitHidden));
	}

	type Moment = { day: number; hour: number; minute: number };
	type Row =
		| { kind: 'time'; key: string; at: Moment }
		/** A notice (role 'system'): a meetup planned or called off */
		| { kind: 'notice'; key: string; text: string }
		/** Money they sent or asked for */
		| { kind: 'payment'; key: string; id: number; payment: PaymentView }
		| {
				kind: 'text';
				key: string;
				message: Message;
				index: number;
				mine: boolean;
				lines: string[];
				at: Moment | null;
				/** Shows its time: the last of a run sent together (same side, same minute) */
				stamped: boolean;
				/** Follows a text from the same side with nothing between: drawn close to it */
				grouped: boolean;
			};

	function sentAt(m: Message): Moment | null {
		return m.sentDay !== null && m.sentHour !== null && m.sentMinute !== null
			? { day: m.sentDay, hour: m.sentHour, minute: m.sentMinute }
			: null;
	}

	// Each text is its own bubble (stored one line per message, as Cupid-AI
	// does; older texts kept several lines in one, shown as a bubble each); a
	// time line where the thread picks up after a gap.
	let rows = $derived.by(() => {
		const out: Row[] = [];
		let last: Moment | null = null;
		messages.forEach((m, index) => {
			const at = sentAt(m);
			if (at && (!last || minutesBetween(last, at) >= TEXT_GAP_MINUTES)) {
				out.push({ kind: 'time', key: `t${m.id}`, at });
			}
			if (at) last = at;
			if (m.payment) {
				out.push({ kind: 'payment', key: `m${m.id}`, id: m.id, payment: m.payment });
				return;
			}
			if (m.role === 'system') {
				out.push({ kind: 'notice', key: `m${m.id}`, text: m.content.replace(/^\[|\]$/g, '') });
				return;
			}
			const lines = m.content
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
			const next = messages[index + 1];
			const nextAt = next ? sentAt(next) : null;
			const sameRun =
				!!next && next.role === m.role && !!at && !!nextAt && minutesBetween(at, nextAt) === 0;
			const prev = out.at(-1);
			const grouped = prev?.kind === 'text' && prev.mine === (m.role === 'user');
			out.push({ kind: 'text', key: `m${m.id}`, message: m, index, mine: m.role === 'user', lines, at, stamped: !sameRun, grouped });
		});
		return out;
	});

	// Message tools, as in an encounter. None of them move the clock: only
	// sending a text does. Not mid-send, and not on the unsaved copy of your
	// text that shows while it's going out (id -1).
	let regenerating = $state(false);
	let impersonating = $state(false);
	let editingId = $state<number | null>(null);
	let editText = $state('');
	let chatInput = $state<ReturnType<typeof TextComposer> | null>(null);
	let busy = $derived(sending || regenerating || impersonating || revealing || answering !== null || paying !== null);
	let lastMessage = $derived(messages.at(-1));
	// Notices (a planned meetup) aren't texts: a reply before one is still the last
	let texts = $derived(messages.filter((m) => m.role !== 'system'));
	// Their reply that ends the thread (several texts), which can be redone
	let lastReply = $derived.by(() => {
		const end = messages.findLastIndex((m) => m.role !== 'system') + 1;
		let start = end;
		while (start > 0 && messages[start - 1].role === 'assistant') start--;
		return messages.slice(start, end);
	});
	let canReroll = $derived(!data.inEncounter && lastReply.length > 0 && lastReply[0].id > 0);
	// Its versions live on its first text: whole replies
	let versions = $derived(lastReply.length > 0 ? getSwipes(lastReply[0]) : []);
	let currentVersion = $derived(lastReply.length > 0 ? (lastReply[0].currentSwipe ?? 0) : 0);

	function getSwipes(message: Message): string[] {
		if (!message.swipes) return [message.content];
		try {
			const swipes = JSON.parse(message.swipes);
			return Array.isArray(swipes) ? swipes : [message.content];
		} catch {
			return [message.content];
		}
	}

	// The sidebar's Phone view shows the latest text
	function contactsChanged() {
		window.dispatchEvent(new Event('contactsUpdated'));
	}

	async function regenerate() {
		if (busy || !canReroll) return;
		regenerating = true;
		error = null;
		scrollToBottom();
		try {
			const request = startTextRequest(requestKey, `/api/phone/${character.id}/regenerate`);
			const { ok, result } = await request.done;
			if (ok) contactsChanged();
			// You left: the thread shows it when it's opened again
			if (!alive) return;
			clearTextRequest(requestKey, request);
			if (!ok) {
				error = result.error || 'Failed to regenerate';
				return;
			}
			// The reply came, but a photo that was meant to go with it didn't
			if (result.problems?.length) error = result.problems.join(' ');
			await showThread(result.messages);
		} catch {
			error = 'Failed to regenerate';
		} finally {
			regenerating = false;
			scrollToBottom();
		}
	}

	// Flip between versions of their last reply; past the newest writes another
	async function swipe(direction: 'left' | 'right') {
		if (busy) return;
		if (direction === 'right' && currentVersion + 1 >= versions.length) {
			await regenerate();
			return;
		}
		const next =
			direction === 'right' ? currentVersion + 1 : currentVersion - 1 < 0 ? versions.length - 1 : currentVersion - 1;
		await change(`/api/phone/${character.id}/version`, 'POST', { index: next }, 'Failed to switch version');
	}

	// Edit, delete and version changes all return the thread
	async function change(url: string, method: string, body: object | null, failure: string): Promise<boolean> {
		try {
			const response = await fetch(url, {
				method,
				headers: body ? { 'Content-Type': 'application/json' } : undefined,
				body: body ? JSON.stringify(body) : undefined
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || failure;
				return false;
			}
			messages = result.messages;
			contactsChanged();
			return true;
		} catch {
			error = failure;
			return false;
		}
	}

	// Record the meetup (or call it off). Takes no time.
	async function changeMeetup(
		method: 'POST' | 'DELETE',
		body?: { locationId: string; day: number; hour: number } | { theirPlace: true; day: number; hour: number }
	) {
		savingMeetup = true;
		error = null;
		try {
			const response = await fetch(`/api/phone/${character.id}/meetup`, {
				method,
				headers: { 'Content-Type': 'application/json' },
				body: body ? JSON.stringify(body) : undefined
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				error = result.error || 'Failed to plan the meetup';
				return;
			}
			// Their place, if it was just written: a location from now on
			if (result.place) registerPlaces([result.place]);
			meetup = result.meetup;
			if (result.messages) messages = result.messages;
			meetupOpen = false;
		} catch (err) {
			console.error('Failed to plan the meetup:', err);
			error = 'Failed to plan the meetup';
		} finally {
			savingMeetup = false;
		}
	}

	// Your next text, written for you. Fills the input; never sent, takes no time.
	async function impersonate(style: ImpersonateStyle) {
		if (busy || data.inEncounter) return;
		impersonating = true;
		error = null;
		try {
			const response = await fetch(`/api/phone/${character.id}/impersonate`, {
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

	function startEdit(message: Message) {
		editingId = message.id;
		editText = message.content;
	}

	async function saveEdit(message: Message) {
		const content = editText.trim();
		if (!content) return;
		if (await change(`/api/phone/${character.id}/messages/${message.id}`, 'PATCH', { content }, 'Failed to save edit')) {
			editingId = null;
		}
	}

	// This text and everything after it, as in an encounter. The clock stays.
	async function remove(message: Message, index: number) {
		const below = messages.length - index - 1;
		if (!confirm(`Delete this text${below > 0 ? ` and ${below} after it` : ''}?`)) return;
		await change(`/api/phone/${character.id}/messages/${message.id}`, 'DELETE', null, 'Failed to delete');
	}

	async function scrollToBottom() {
		await tick();
		scroller?.scrollTo({ top: scroller.scrollHeight });
	}
	scrollToBottom();

	async function send(text: string) {
		if (busy || data.inEncounter) return;
		sending = true;
		error = null;
		// Shown at once; replaced by the server's thread when the reply is in
		const before = messages;
		// Nothing of yours to show for Generate (an empty send: they text again)
		if (text) messages = [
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
				reaction: null,
				sentDay: clock.day,
				sentHour: clock.hour,
				sentMinute: clock.minute,
				createdAt: new Date()
			}
		];
		scrollToBottom();
		pickedUp = false;
		let pickedUpAt = 0;
		const pickUp = new Promise<void>((resolve) =>
			setTimeout(() => {
				pickedUp = true;
				pickedUpAt = performance.now();
				// The dots come in under your text: bring them into view
				if (sending) scrollToBottom();
				resolve();
			}, PICK_UP_MS.min + Math.random() * (PICK_UP_MS.max - PICK_UP_MS.min))
		);
		try {
			const request = startTextRequest(requestKey, `/api/phone/${character.id}/send`, { message: text });
			const { ok, status: code, result } = await request.done;
			if (ok) {
				contactsChanged();
				// The text took time: the page behind the phone shows the clock too
				if (embedded) invalidateAll();
			}
			// You left: the thread shows it when it's opened again
			if (!alive) return;
			clearTextRequest(requestKey, request);
			if (!ok) {
				error = result.error || 'Failed to send';
				// A failed reply still sent your text (it's saved); anything else didn't
				if (code !== 502) messages = before;
				return;
			}
			clock = { day: result.game.day, hour: result.game.hour, minute: result.game.minute };
			money = result.game.money;
			if (result.problems?.length) error = result.problems.join(' ');
			// The reply waits for them to pick up and type it
			await pickUp;
			const typed = performance.now() - pickedUpAt;
			if (typed < MIN_TYPING_MS) await new Promise((resolve) => setTimeout(resolve, MIN_TYPING_MS - typed));
			await showThread(result.messages);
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

<!-- Edit and delete beside a text, shown on hover (Cupid-AI's message tools) -->
{#snippet tools(m: Message, index: number, theirs: boolean)}
	<div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity {theirs ? '' : 'order-first'}">
		<!-- A photo can be deleted, not edited -->
		{#if !parseSdImage(m.content)}
			<button
				onclick={() => startEdit(m)}
				disabled={busy}
				class="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] rounded-lg transition disabled:opacity-40"
				title="Edit"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
				</svg>
			</button>
		{/if}
		<button
			onclick={() => remove(m, index)}
			disabled={busy}
			class="p-1.5 text-[var(--text-muted)] hover:text-[var(--error)] hover:bg-[var(--bg-tertiary)] rounded-lg transition disabled:opacity-40"
			title="Delete this and everything after it"
		>
			<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
			</svg>
		</button>
	</div>
{/snippet}

<!-- How close you are, their mood and state -->
{#snippet pills()}
						<!-- How close you are (people.ts) -->
						<span
							class="text-xs px-2 py-0.5 rounded-full border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] tabular-nums"
							title="{Math.round(data.relationship)} points"
						>
							{relationshipLevel(data.relationship).label}
						</span>
						<!-- Mood and state (Cupid-AI's status bar); the goal is private, on hover -->
						{#if status.mood}
							<span
								class="text-xs italic px-2 py-0.5 rounded-full border border-[var(--border-secondary)] bg-[var(--bg-tertiary)] text-[var(--text-secondary)]"
								title={status.goal ? `Wants to: ${status.goal}` : undefined}
							>
								{status.mood}
							</span>
						{/if}
						{#if status.state}
							<span class="text-xs font-semibold px-2 py-0.5 rounded-full border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-primary)]">
								{status.state}
							</span>
						{/if}
{/snippet}

<!-- The texts, and anything that went wrong -->
{#snippet thread()}
			<div class="flex-1 min-w-0 flex flex-col">
				{#if data.inEncounter}
					<div class="mx-2 mb-2 p-4 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] text-sm">
						You're talking to someone in person. Finish that conversation before you text.
					</div>
				{/if}

				<div bind:this={scroller} use:stickToBottom class="flex-1 min-h-0 overflow-y-auto">
					<div class="{embedded ? 'px-3' : 'px-2'} py-3 flex flex-col">
						{#if rows.length === 0}
							<p class="text-center text-sm text-[var(--text-muted)] py-16">
								No texts yet. Say hi to {character.name}.
							</p>
						{/if}
						{#each rows as row (row.key)}
							{#if row.kind === 'notice'}
								<!-- As in an encounter (and Cupid-AI): a pill, nobody's text -->
								<div class="flex justify-center my-3">
									<div class="max-w-[90%] text-center text-xs leading-relaxed text-[var(--text-muted)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] px-3.5 py-1.5 rounded-2xl">
										{row.text}
									</div>
								</div>
							{:else if row.kind === 'payment'}
								{@const p = row.payment}
								<!-- Money, as the payment app's card on their side of the thread -->
								<div class="mt-3 self-start {embedded ? 'w-56' : 'w-64'} max-w-full rounded-2xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-3.5 {arrived.has(row.id) ? 'animate-slide-up' : ''}">
									<p class="text-xs text-[var(--text-muted)]">{character.name} {p.kind === 'gift' ? 'sent you' : 'requests'}</p>
									<p class="text-2xl font-bold tabular-nums leading-tight {p.kind === 'gift' ? 'text-[var(--success)]' : 'text-[var(--text-primary)]'}">
										{p.kind === 'gift' ? '+' : ''}{formatMoney(p.amount)}
									</p>
									{#if p.note}<p class="text-sm text-[var(--text-secondary)] mt-0.5 break-words">{p.note}</p>{/if}
									{#if p.state === 'open'}
										<div class="mt-2.5 flex items-center gap-2">
											{#if money < p.amount}
												<span class="flex-1 text-xs text-[var(--text-muted)]">You don't have {formatMoney(p.amount)}</span>
											{:else}
												<button
													type="button"
													onclick={() => answerPayment(p, true)}
													disabled={busy}
													class="flex-1 px-3 py-1.5 rounded-full text-sm font-medium bg-[var(--accent-primary)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40 transition"
												>
													Pay
												</button>
											{/if}
											<button
												type="button"
												onclick={() => answerPayment(p, false)}
												disabled={busy}
												class="flex-1 px-3 py-1.5 rounded-full text-sm text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-40 transition"
											>
												Decline
											</button>
										</div>
									{:else}
										<p class="text-xs text-[var(--text-muted)] mt-1.5">{p.state === 'declined' ? 'Declined' : p.kind === 'gift' ? 'Received' : 'Paid'}</p>
									{/if}
								</div>
							{:else if row.kind === 'time'}
								<p class="text-center text-[0.7rem] text-[var(--text-muted)] mt-5 mb-2">
									{weekdayLabel(row.at.day)},
									<span class="tabular-nums {PHASE_TEXT[phaseAt(row.at.hour).id]}">{timeLabel(row.at.hour, row.at.minute)}</span>
								</p>
							{:else}
								{@const m = row.message}
								{@const isLast = m.id === texts.at(-1)?.id}
								<div class="group flex items-end gap-1.5 {row.grouped ? 'mt-0.5' : 'mt-3'} {row.mine ? 'justify-end' : 'justify-start'} {arrived.has(m.id) ? 'animate-slide-up' : ''}">
									{#if row.mine && m.id > 0 && editingId !== m.id}
										{@render tools(m, row.index, false)}
									{/if}

									{#if editingId === m.id}
										<div class="w-full {WIDTH} flex flex-col gap-2">
											<!-- svelte-ignore a11y_autofocus -->
											<textarea
												bind:value={editText}
												autofocus
												rows={Math.max(2, editText.split('\n').length)}
												onkeydown={(e) => {
													if (e.key === 'Escape') editingId = null;
													if (e.key === 'Enter' && !e.shiftKey) {
														e.preventDefault();
														saveEdit(m);
													}
												}}
												class="w-full px-4 py-3 rounded-2xl bg-[var(--bg-tertiary)] text-[var(--text-primary)] border border-[var(--border-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)] resize-y leading-relaxed"
											></textarea>
											<div class="flex gap-2 {row.mine ? 'justify-end' : ''}">
												<button
													onclick={() => (editingId = null)}
													class="px-4 py-1.5 rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] transition"
												>
													Cancel
												</button>
												<button
													onclick={() => saveEdit(m)}
													disabled={!editText.trim()}
													class="px-4 py-1.5 rounded-lg text-sm font-medium bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40 transition"
												>
													Save
												</button>
											</div>
										</div>
									{:else}
										<div class="{WIDTH} flex flex-col gap-0.5 {row.mine ? 'items-end' : 'items-start'}">
											{#if parseSdImage(m.content)}
												<!-- A photo: the template's chat image (thumbnail, lightbox), its time under it -->
												<div class="flex flex-col gap-1 {row.mine ? 'items-end' : 'items-start'} {regenerating && lastReply.some((r) => r.id === m.id) ? 'opacity-50' : ''}">
													<ChatMessage content={m.content} role={row.mine ? 'user' : 'assistant'} />
													{#if row.at && row.stamped}
														<p class="text-xs tabular-nums text-[var(--text-muted)] px-1">{timeLabel(row.at.hour, row.at.minute)}</p>
													{/if}
												</div>
											{:else}
											{#each row.lines as line, i (i)}
												{@const tail = i === row.lines.length - 1 && row.stamped}
												<div
													class="relative rounded-[1.15rem] {PAD} {row.mine
														? `bg-gradient-to-br from-[var(--user-bubble-from)] to-[var(--user-bubble-to)] text-[var(--text-primary)] ${tail ? 'rounded-br-md' : ''}`
														: `bg-[var(--bg-tertiary)] text-[var(--text-primary)] ${tail ? 'rounded-bl-md' : ''}`} {regenerating && lastReply.some((r) => r.id === m.id) ? 'opacity-50' : ''}"
												>
													<p class="whitespace-pre-wrap break-words leading-snug">{line}</p>
													<!-- Their reaction to your text (Cupid-AI's badge), on its last bubble -->
													{#if i === row.lines.length - 1 && m.reaction}
														<span class="absolute -bottom-2 -left-2 rounded-full px-1.5 py-0.5 text-sm leading-none bg-[var(--bg-secondary)] border border-[var(--border-secondary)] shadow-lg animate-slide-up" title="{character.name} reacted">{m.reaction}</span>
													{/if}
												</div>
												<!-- The time goes under the last text of a run sent together -->
												{#if tail && row.at}
													<p class="text-[0.65rem] tabular-nums text-[var(--text-muted)] px-1.5 {m.reaction && row.mine ? 'mt-2' : 'mt-0.5'}">
														{timeLabel(row.at.hour, row.at.minute)}
													</p>
												{/if}
											{/each}
											{/if}
										</div>
									{/if}

									{#if !row.mine && m.id > 0 && editingId !== m.id}
										<div class="flex flex-col items-start gap-1">
											{#if isLast && canReroll}
												{@const swipes = versions}
												<!-- Versions of their last reply; past the newest writes another -->
												<div class="flex items-center gap-0.5 {swipes.length > 1 ? '' : 'opacity-0 group-hover:opacity-100'} transition-opacity">
													{#if swipes.length > 1}
														<button
															onclick={() => swipe('left')}
															disabled={busy}
															class="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] rounded-lg transition disabled:opacity-40"
															title="Previous version"
														>
															<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" /></svg>
														</button>
														<span class="text-xs text-[var(--text-muted)] tabular-nums min-w-[2rem] text-center">{currentVersion + 1}/{swipes.length}</span>
													{/if}
													<button
														onclick={() => swipe('right')}
														disabled={busy}
														class="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] rounded-lg transition disabled:opacity-40"
														title={currentVersion + 1 < swipes.length ? 'Next version' : 'Write another version'}
													>
														<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" /></svg>
													</button>
												</div>
											{/if}
											{@render tools(m, row.index, true)}
										</div>
									{/if}
								</div>
							{/if}
						{/each}
						{#if (sending && pickedUp) || regenerating || revealing}
							<!-- Typing dots, as a bubble of theirs -->
							<div class="mt-3 self-start flex items-center gap-1 rounded-[1.15rem] rounded-bl-md bg-[var(--bg-tertiary)] px-3.5 py-3" role="status" aria-label="{character.name} is typing">
								<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>
							</div>
						{/if}
					</div>
				</div>

				{#if error}
					<div class="mx-2 mt-2 p-4 rounded-xl border border-[var(--error)]/40 bg-[var(--bg-secondary)] text-[var(--error)] text-sm">
						{error}
					</div>
				{/if}
			</div>
{/snippet}

<!-- A favour you've said yes to -->
{#snippet promised()}
	{#if promise}
		<button
			type="button"
			onclick={backOut}
			disabled={busy}
			class="text-[0.7rem] px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 tabular-nums transition"
			title="Back out"
		>
			{promise}
		</button>
	{/if}
{/snippet}

{#snippet input()}
		{#if favour?.state === 'asked'}
			<div class="mx-3 mb-1 p-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex-shrink-0 {embedded ? '' : 'w-full max-w-4xl self-center'}">
				<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">
					{character.name} asks a favour
				</p>
				<p class="text-sm text-[var(--text-primary)] mt-0.5 tabular-nums">{favour.ask.charAt(0).toUpperCase() + favour.ask.slice(1)}.</p>
				<div class="mt-2.5 flex items-center gap-2 flex-wrap">
					{#if favour.kind === 'loan' && money < (favour.amount ?? 0)}
						<span class="flex-1 text-xs text-[var(--text-muted)]">You don't have {formatMoney(favour.amount ?? 0)}</span>
					{:else}
						<button
							type="button"
							onclick={() => answerFavour(true)}
							disabled={busy}
							class="flex-1 px-3 py-2 rounded-full text-sm font-medium bg-[var(--accent-primary)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40 transition tabular-nums"
						>
							{answering === 'yes' ? 'Working…' : favour.kind === 'loan' ? `Lend ${formatMoney(favour.amount ?? 0)}` : 'Say yes'}
						</button>
					{/if}
					<button
						type="button"
						onclick={() => answerFavour(false)}
						disabled={busy}
						class="px-4 py-2 rounded-full text-sm text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-40 transition"
					>
						{answering === 'no' ? 'Working…' : 'Say no'}
					</button>
				</div>
			</div>
		{/if}
		{#if confirming}
			<div class="mx-3 mb-1 p-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex-shrink-0 {embedded ? '' : 'w-full max-w-4xl self-center'}" role="alertdialog" aria-label={confirming === 'block' ? `Block ${character.name}?` : `Remove ${character.name}?`}>
				<p class="text-sm font-medium text-[var(--text-primary)]">
					{confirming === 'block' ? `Block ${character.name}?` : `Remove ${character.name} from your contacts?`}
				</p>
				<p class="text-xs text-[var(--text-secondary)] mt-0.5">
					{confirming === 'block'
						? `They leave your phone and won't swap numbers with you again, in person or on an app, until you unblock them in Messages.`
						: `They leave your phone, and how close you are goes with them. You can still run into them, and swap numbers again.`}
				</p>
				<div class="mt-2.5 flex gap-2">
					<button
						type="button"
						onclick={() => removeContact(confirming!)}
						disabled={removing}
						class="flex-1 px-3 py-2 rounded-full text-sm font-medium text-[var(--error)] border border-[var(--error)]/40 hover:bg-[var(--error)]/10 disabled:opacity-40 transition"
					>
						{removing ? 'Working…' : confirming === 'block' ? 'Block' : 'Remove'}
					</button>
					<button
						type="button"
						onclick={() => (confirming = null)}
						disabled={removing}
						class="px-4 py-2 rounded-full text-sm text-[var(--text-primary)] border border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-40 transition"
					>
						Cancel
					</button>
				</div>
			</div>
		{/if}
		<TextComposer
			bind:this={chatInput}
			disabled={busy || data.inEncounter}
			{canReroll}
			{impersonating}
			characterName={character.name}
			onSend={send}
			onGenerate={() => send('')}
			onRegenerate={regenerate}
			onImpersonate={impersonate}
			onPlanMeetup={() => openMeetup(false)}
			onMeetAtTheirPlace={() => openMeetup(true)}
			onRemove={() => (confirming = 'remove')}
			onBlock={() => (confirming = 'block')}
			blockLabel="Block {character.name}"
			roomy={!embedded}
		/>
{/snippet}

{#if embedded}
	<div class="h-full flex flex-col">
		<!-- How they are right now and a meetup, only when there's something to say:
		     the phone's header already names them and how close you are -->
		{#if status.mood || status.state || meetup || promise}
			<div class="flex items-center justify-center gap-1.5 flex-wrap px-4 pt-2.5 flex-shrink-0">
				{#if status.mood}
					<span
						class="text-[0.7rem] italic px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
						title={status.goal ? `Wants to: ${status.goal}` : undefined}
					>
						{status.mood}
					</span>
				{/if}
				{#if status.state}
					<span class="text-[0.7rem] font-medium px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-primary)]">
						{status.state}
					</span>
				{/if}
				{#if meetup}
					<button
						type="button"
						onclick={() => openMeetup(getLocation(meetup!.locationId).ownerCharacterId !== undefined)}
						class="inline-flex items-center gap-1 text-[0.7rem] px-2.5 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums transition"
						title="Change or call off"
					>
						<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
						</svg>
						{meetupLabel(meetup, clock.day)}
					</button>
				{/if}
				{@render promised()}
			</div>
		{/if}
		<div class="flex-1 min-h-0 flex">
			{@render thread()}
		</div>
		{@render input()}
	</div>
{:else}
	<div class="h-full flex flex-col bg-[var(--bg-primary)]">
		<!-- Header, as in an encounter: back, who, the clock -->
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
				<div class="min-w-0">
					<h1 class="text-2xl font-bold text-[var(--text-primary)] leading-tight truncate">{character.name}</h1>
					<div class="flex items-center gap-2 flex-wrap">
						<p class="text-sm text-[var(--text-muted)]">{sending ? 'typing…' : 'Texting'}</p>
						{@render pills()}
						{@render promised()}
					</div>
				</div>
			</div>

			<div class="flex items-center gap-8">
				{#if meetup}
					<button
						type="button"
						onclick={() => openMeetup(getLocation(meetup!.locationId).ownerCharacterId !== undefined)}
						class="text-left group"
						title="Change or call off"
					>
						<p class="text-[0.7rem] uppercase tracking-wider text-[var(--text-muted)]">Meetup</p>
						<p class="text-xl font-semibold text-[var(--text-primary)] tabular-nums group-hover:underline">
							{meetupLabel(meetup, clock.day)}
						</p>
					</button>
				{/if}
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

		<!-- Portrait panel | the thread -->
		<div class="flex-1 min-h-0 flex gap-4 p-4">
			<div
				class="relative hidden lg:block overflow-hidden rounded-2xl shadow-2xl flex-shrink-0 border border-[var(--border-primary)] group transition-all duration-300 {portraitHidden
					? 'lg:hidden'
					: 'w-[320px]'}"
			>
				{#if character.image}
					<img src={character.image} alt={character.name} class="absolute inset-0 w-full h-full object-cover object-center" />
				{:else}
					<div class="absolute inset-0 bg-[var(--bg-tertiary)] flex items-center justify-center text-6xl font-bold text-[var(--text-muted)]">
						{character.name.charAt(0).toUpperCase()}
					</div>
				{/if}
				<div class="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-black/50 via-black/20 to-transparent"></div>
				{#if thought}
					<!-- Their thought, top left (Cupid-AI's) -->
					<div class="absolute top-4 left-4 right-16 animate-slide-up">
						<div class="bg-black/60 backdrop-blur-md rounded-lg px-3 py-2 shadow-xl border border-white/10 flex items-start gap-2">
							<span class="text-base opacity-60">💭</span>
							<p class="text-xs text-white/90 leading-relaxed italic">{thought}</p>
						</div>
					</div>
				{/if}
				<button
					onclick={togglePortrait}
					class="absolute top-4 right-4 p-2 bg-black/40 hover:bg-black/60 backdrop-blur-sm rounded-lg shadow-lg text-white opacity-0 group-hover:opacity-100 transition-all"
					title="Hide picture"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
					</svg>
				</button>
				<!-- Name over a blurred fade at the bottom -->
				<div class="absolute bottom-0 left-0 right-0 h-32">
					<div
						class="absolute inset-0 backdrop-blur-sm"
						style="mask-image: linear-gradient(to top, black 0%, rgba(0,0,0,0.5) 40%, transparent 100%); -webkit-mask-image: linear-gradient(to top, black 0%, rgba(0,0,0,0.5) 40%, transparent 100%);"
					></div>
					<div class="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>
					<h2 class="absolute bottom-5 left-5 right-5 text-xl font-bold text-white drop-shadow-lg truncate">{character.name}</h2>
				</div>
			</div>
			{#if portraitHidden}
				<button
					onclick={togglePortrait}
					class="hidden lg:flex w-12 flex-shrink-0 items-center justify-center bg-[var(--bg-secondary)] border border-[var(--border-primary)] rounded-xl shadow-lg text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)] transition-all"
					title="Show picture"
				>
					<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
					</svg>
				</button>
			{/if}

			{@render thread()}

			<!-- Remembered: their memories of meeting you in person, balancing the
			     portrait so the thread sits in the middle. Wide screens only, as
			     the encounter page's side columns. -->
			<aside class="hidden 2xl:flex w-[320px] flex-shrink-0 flex-col rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">
				<h2 class="px-5 pt-5 pb-3 text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">Remembered</h2>
				<div class="flex-1 min-h-0 overflow-y-auto px-5 pb-5 space-y-5">
					{#each data.memories as memory (memory.key)}
						<article>
							<p class="text-xs text-[var(--text-muted)]">{memory.heading}</p>
							<p class="mt-1.5 text-sm text-[var(--text-secondary)] leading-relaxed">{memory.summary}</p>
							<a
								href={memory.href}
								class="inline-block mt-2 text-xs text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition"
							>
								Read the conversation →
							</a>
						</article>
					{:else}
						<p class="text-sm text-[var(--text-muted)]">
							Nothing yet. Meetings are remembered once they end.
						</p>
					{/each}
				</div>
			</aside>
		</div>

		{@render input()}
	</div>
{/if}

<!-- The phone is a transformed box, which would trap a fixed dialog inside
     it: there the modal is moved out to the page -->
<div use:outOfPhone>
<MeetupModal
	bind:show={meetupOpen}
	day={clock.day}
	hour={clock.hour}
	minute={clock.minute}
	characterName={character.name}
	current={meetup}
	saving={savingMeetup}
	theirPlace={meetupTheirPlace}
	onPlan={(locationId, day, hour) =>
		changeMeetup('POST', locationId === null ? { theirPlace: true, day, hour } : { locationId, day, hour })}
	onCallOff={() => changeMeetup('DELETE')}
/>
</div>
