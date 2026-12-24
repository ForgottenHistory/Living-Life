<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { clearTextRequest, getTextRequest, startTextRequest } from '$lib/stores/textRequests';
	import type { UnknownThreadView } from '$lib/server/services/unknownNumberService';
	import type { UnknownText } from '$lib/server/db/schema';
	import { minutesBetween, phaseAt, TEXT_GAP_MINUTES, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { formatMoney } from '$lib/game/money';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { stickToBottom } from '$lib/components/chat/stickToBottom';
	import TextComposer from './TextComposer.svelte';

	/**
	 * A thread with a number you don't have, inside the phone's Messages: a
	 * wrong number or a scammer (unknownNumberService). Bubbles as in
	 * TextThread; a scammer's ask shows as a bar over the input with Send and
	 * Block. A wrong number you've got talking to becomes a contact
	 * (`onSaved`), and the phone opens their thread instead.
	 */
	let {
		data,
		onSaved,
		onChanged
	}: {
		data: UnknownThreadView;
		onSaved: (characterId: number) => void;
		/** Something the list shows changed (read, blocked, the last text). */
		onChanged: () => void;
	} = $props();

	let view = $state<UnknownThreadView>(data);
	let sending = $state(false);
	let paying = $state(false);
	let error = $state<string | null>(null);
	let scroller = $state<HTMLDivElement | null>(null);
	let busy = $derived(sending || paying);

	type Moment = { day: number; hour: number; minute: number };
	type Row =
		| { kind: 'time'; key: string; at: Moment }
		| { kind: 'notice'; key: string; text: string }
		| { kind: 'text'; key: string; text: UnknownText; mine: boolean; stamped: boolean; grouped: boolean };

	const at = (t: UnknownText): Moment => ({ day: t.sentDay, hour: t.sentHour, minute: t.sentMinute });

	let rows = $derived.by(() => {
		const out: Row[] = [];
		let last: Moment | null = null;
		view.texts.forEach((t, i) => {
			const when = at(t);
			if (!last || minutesBetween(last, when) >= TEXT_GAP_MINUTES) out.push({ kind: 'time', key: `t${t.id}`, at: when });
			last = when;
			if (t.role === 'system') {
				out.push({ kind: 'notice', key: `n${t.id}`, text: t.content });
				return;
			}
			const next = view.texts[i + 1];
			const sameRun = !!next && next.role === t.role && minutesBetween(when, at(next)) === 0;
			const prev = out.at(-1);
			out.push({
				kind: 'text',
				key: `m${t.id}`,
				text: t,
				mine: t.role === 'user',
				stamped: !sameRun,
				grouped: prev?.kind === 'text' && prev.mine === (t.role === 'user')
			});
		});
		return out;
	});

	function scrollToBottom() {
		requestAnimationFrame(() => scroller?.scrollTo({ top: scroller.scrollHeight }));
	}

	async function post(path: string, body?: unknown) {
		const response = await fetch(`/api/phone/unknown/${view.id}/${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body ?? {})
		});
		const result = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(result.error ?? 'Something went wrong');
		return result;
	}

	let alive = true;
	onDestroy(() => (alive = false));

	// A reply that was still coming when you left the thread, as in TextThread
	const requestKey = `unknown:${data.id}`;
	onMount(async () => {
		const request = getTextRequest(requestKey);
		if (!request) return;
		const waiting = request.outcome === null;
		if (waiting) {
			sending = true;
			scrollToBottom();
		}
		const { ok, result } = await request.done;
		if (!alive) return;
		clearTextRequest(requestKey, request);
		if (waiting) sending = false;
		if (!ok) error = result.error ?? 'Failed to send';
		else if (result.savedAs) return onSaved(result.savedAs);
		else {
			if (waiting || (result.view.texts.at(-1)?.id ?? 0) > (view.texts.at(-1)?.id ?? 0)) view = result.view;
			if (result.problems?.length) error = result.problems.join(' ');
		}
		scrollToBottom();
	});

	async function send(message: string) {
		if (busy) return;
		error = null;
		sending = true;
		// Your text shows at once, as in TextThread
		const before = view.texts;
		view.texts = [
			...before,
			{ id: -1, threadId: view.id, role: 'user', content: message, sentDay: view.game.day, sentHour: view.game.hour, sentMinute: view.game.minute, createdAt: new Date() }
		];
		scrollToBottom();
		try {
			const request = startTextRequest(requestKey, `/api/phone/unknown/${view.id}/send`, { message });
			const { ok, result } = await request.done;
			// You left: the thread shows it when it's opened again
			if (!alive) {
				if (ok) {
					onChanged();
					invalidateAll();
				}
				return;
			}
			clearTextRequest(requestKey, request);
			if (!ok) throw new Error(result.error ?? 'Failed to send');
			onChanged();
			// The text took a minute: the page behind the phone shows the clock
			invalidateAll();
			if (result.savedAs) {
				onSaved(result.savedAs);
				return;
			}
			view = result.view;
			if (result.problems?.length) error = result.problems.join(' ');
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to send';
			view.texts = before;
		} finally {
			sending = false;
			scrollToBottom();
		}
	}

	async function pay() {
		if (busy) return;
		error = null;
		paying = true;
		try {
			const result = await post('pay');
			view = result.view;
			if (result.problems?.length) error = result.problems.join(' ');
			onChanged();
			invalidateAll();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to send the money';
		} finally {
			paying = false;
			scrollToBottom();
		}
	}

	async function block() {
		if (busy) return;
		error = null;
		try {
			view = (await post('block')).view;
			onChanged();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to block';
		}
		scrollToBottom();
	}

	let short = $derived(view.asking ? view.game.money < view.asking.amount : false);
</script>

<div class="h-full flex flex-col">
	{#if view.hunch}
		<!-- Logic: a hunch about who this is -->
		<p class="px-4 pt-2.5 text-center text-[0.7rem] italic text-[var(--text-muted)] flex-shrink-0">{view.hunch}</p>
	{/if}

	<div bind:this={scroller} use:stickToBottom class="flex-1 min-h-0 overflow-y-auto">
		<div class="px-3 py-3 flex flex-col">
			{#each rows as row (row.key)}
				{#if row.kind === 'time'}
					<p class="text-center text-[0.7rem] text-[var(--text-muted)] mt-5 mb-2">
						{weekdayLabel(row.at.day)},
						<span class="tabular-nums {PHASE_TEXT[phaseAt(row.at.hour).id]}">{timeLabel(row.at.hour, row.at.minute)}</span>
					</p>
				{:else if row.kind === 'notice'}
					<div class="flex justify-center my-3">
						<div class="max-w-[90%] text-center text-xs leading-relaxed text-[var(--text-muted)] bg-[var(--bg-secondary)] border border-[var(--border-primary)] px-3.5 py-1.5 rounded-2xl">
							{row.text}
						</div>
					</div>
				{:else}
					<div class="flex flex-col {row.grouped ? 'mt-0.5' : 'mt-3'} {row.mine ? 'items-end' : 'items-start'} {row.text.id < 0 ? 'opacity-70' : ''}">
						<div
							class="max-w-[78%] rounded-[1.15rem] px-3.5 py-[0.45rem] text-sm {row.mine
								? `bg-gradient-to-br from-[var(--user-bubble-from)] to-[var(--user-bubble-to)] text-[var(--text-primary)] ${row.stamped ? 'rounded-br-md' : ''}`
								: `bg-[var(--bg-tertiary)] text-[var(--text-primary)] ${row.stamped ? 'rounded-bl-md' : ''}`}"
						>
							<p class="whitespace-pre-wrap break-words leading-snug">{row.text.content}</p>
						</div>
						{#if row.stamped}
							<p class="text-[0.65rem] tabular-nums text-[var(--text-muted)] px-1.5 mt-0.5">
								{timeLabel(row.text.sentHour, row.text.sentMinute)}
							</p>
						{/if}
					</div>
				{/if}
			{/each}
			{#if sending}
				<div class="mt-3 self-start flex items-center gap-1 rounded-[1.15rem] rounded-bl-md bg-[var(--bg-tertiary)] px-3.5 py-3" role="status" aria-label="Typing">
					<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>
				</div>
			{/if}
		</div>
	</div>

	{#if error}
		<div class="mx-3 mb-1 p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--bg-secondary)] text-[var(--error)] text-xs">{error}</div>
	{/if}

	{#if view.asking}
		<!-- Their ask: hand it over, or block them -->
		<div class="mx-3 mb-1 p-3 rounded-2xl bg-[var(--bg-secondary)] border border-[var(--border-primary)] flex-shrink-0">
			<p class="text-xs text-[var(--text-muted)]">They're asking for</p>
			<p class="text-lg font-semibold text-[var(--text-primary)] tabular-nums leading-tight">{formatMoney(view.asking.amount)}</p>
			<p class="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">{view.asking.pretext}</p>
			<div class="mt-2.5 flex gap-2">
				<button
					type="button"
					onclick={pay}
					disabled={busy || short || view.inEncounter}
					class="flex-1 px-3 py-2 rounded-full text-sm font-medium bg-[var(--accent-primary)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-40 transition"
					title={short ? `You have ${formatMoney(view.game.money)}` : undefined}
				>
					{paying ? 'Sending…' : `Send ${formatMoney(view.asking.amount)}`}
				</button>
				<button
					type="button"
					onclick={block}
					disabled={busy}
					class="px-4 py-2 rounded-full text-sm text-[var(--error)] border border-[var(--border-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-40 transition"
				>
					Block
				</button>
			</div>
		</div>
	{/if}

	{#if view.state === 'blocked'}
		<p class="px-4 py-4 text-center text-xs text-[var(--text-muted)] flex-shrink-0">You blocked this number.</p>
	{:else if view.inEncounter}
		<p class="px-4 py-4 text-center text-xs text-[var(--text-muted)] flex-shrink-0">You're talking to someone in person.</p>
	{:else}
		<TextComposer
			disabled={busy}
			canReroll={false}
			impersonating={false}
			characterName={view.number}
			onSend={send}
			onBlock={block}
		/>
	{/if}
</div>
