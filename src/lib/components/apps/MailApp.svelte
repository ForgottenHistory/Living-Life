<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { Game } from '$lib/server/db/schema';
	import { getLocation } from '$lib/game/city';
	import { addMinutes, phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import type { MailAction, MailFolder, MailView } from '$lib/game/mail';
	import { PRIMARY_BUTTON, SECONDARY_BUTTON } from '$lib/components/game/buttons';
	import { getCityActions } from '$lib/components/game/cityContext';
	import { PHASE_TEXT } from '$lib/components/game/tones';

	/**
	 * Mail: inbox, spam and trash. On the phone a list that opens a mail over
	 * itself; on the home computer (`wide`) folders, list and reader side by
	 * side. Which mails are fakes isn't known here: the address, the greeting
	 * and what they ask for are all there is to go on.
	 */
	let {
		data,
		windowed = false,
		wide = false,
		onRead
	}: {
		data: { game: Game; mails: MailView[] };
		/** In a window on the home computer: its own scroller, and its own way back. */
		windowed?: boolean;
		/** Three panes, filling the height it's given. */
		wide?: boolean;
		/** A mail was opened: fetch the data again. */
		onRead?: () => void;
	} = $props();

	const city = getCityActions();

	const FOLDERS: readonly { id: MailFolder; label: string; empty: string }[] = [
		{ id: 'inbox', label: 'Inbox', empty: 'Nothing here. Enjoy it while it lasts.' },
		{ id: 'spam', label: 'Spam', empty: 'No spam. Suspicious.' },
		{ id: 'trash', label: 'Trash', empty: 'The trash is empty.' }
	];

	let folder = $state<MailFolder>('inbox');
	let openId = $state<number | null>(null);
	// Opened here, before the data says so
	let opened = $state<number[]>([]);
	let busy = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let error = $state<string | null>(null);

	let shown = $derived(data.mails.filter((m) => m.folder === folder));
	let current = $derived(data.mails.find((m) => m.id === openId) ?? null);
	const isUnread = (mail: MailView) => !mail.read && !opened.includes(mail.id);
	const unreadIn = (id: MailFolder) => data.mails.filter((m) => m.folder === id && isUnread(m)).length;

	/** The phone's back button: from a mail to the list, or false when already there. */
	export function goBack(): boolean {
		if (openId === null) return false;
		openId = null;
		notice = null;
		error = null;
		return true;
	}

	async function post(action: string, body: object) {
		const response = await fetch(`/api/games/${data.game.id}/mail/${action}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		});
		const result = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(result.error ?? 'Something went wrong');
		return result;
	}

	async function run(key: string, action: string, body: object) {
		if (busy) return null;
		busy = key;
		error = null;
		notice = null;
		try {
			const result = await post(action, body);
			notice = result.notice ?? null;
			await invalidateAll();
			return result;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not reach the server';
			return null;
		} finally {
			busy = null;
		}
	}

	function pick(next: MailFolder) {
		folder = next;
		openId = null;
		notice = null;
		error = null;
	}

	async function open(mail: MailView) {
		openId = mail.id;
		notice = null;
		error = null;
		if (!isUnread(mail)) return;
		opened.push(mail.id);
		try {
			await post('read', { mailId: mail.id });
			// The phone counts its badges again
			window.dispatchEvent(new Event('contactsUpdated'));
			onRead?.();
		} catch (e) {
			console.error('Failed to mark the mail read:', e);
		}
	}

	async function press(mail: MailView, action: MailAction) {
		if (!action.passes) {
			await run(`${action.id}:${mail.id}`, action.id, { mailId: mail.id });
			return;
		}
		error = null;
		notice = null;
		const result = await city.passTime(`mail:${mail.id}`, action.passes.label, getLocation(data.game.locationId).name, `/api/games/${data.game.id}/mail/work`, {
			body: { mailId: mail.id }
		});
		if (result) {
			const text = [result.notice, city.passedOutNotice(result)].filter(Boolean).join(' ');
			notice = text;
			city.setNotice(text);
		}
	}

	async function file(mail: MailView, action: 'report' | 'move', to?: MailFolder) {
		const result = await run(`${action}:${mail.id}`, action, { mailId: mail.id, ...(to ? { folder: to } : {}) });
		if (result) openId = null;
	}

	/** "14:20" today, "Mon 14:20" this week, else the day. */
	function stamp(at: number): { text: string; hour: number } {
		const when = addMinutes(1, 0, 0, at);
		const ago = data.game.day - when.day;
		const time = timeLabel(when.hour, when.minute);
		return { hour: when.hour, text: ago === 0 ? time : ago < 7 ? `${weekdayLabel(when.day).slice(0, 3)} ${time}` : `Day ${when.day}` };
	}

	let working = $derived(busy !== null || city.busy() !== null);
	const QUIET = 'text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40 transition';
</script>

{#snippet messages()}
	{#if notice}
		<div class="p-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 text-[var(--text-primary)] text-sm" role="status">{notice}</div>
	{/if}
	{#if error}
		<div class="p-3 rounded-xl border border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--error)] text-sm" role="alert">{error}</div>
	{/if}
{/snippet}

{#snippet folderTools()}
	{#if folder === 'trash' && shown.length > 0}
		<button type="button" class={QUIET} disabled={working} onclick={() => run('empty', 'empty-trash', {})}>Empty the trash</button>
	{:else if folder !== 'trash' && unreadIn(folder) > 0}
		<button type="button" class={QUIET} disabled={working} onclick={() => run('read-all', 'read-all', { folder })}>Mark all read</button>
	{/if}
{/snippet}

{#snippet list()}
	{#each shown as mail (mail.id)}
		{@const when = stamp(mail.sentAt)}
		{@const fresh = isUnread(mail)}
		<button
			type="button"
			onclick={() => open(mail)}
			aria-current={openId === mail.id}
			class="w-full text-left flex gap-2.5 px-3 py-3 border-b border-[var(--border-primary)] last:border-b-0 transition {openId === mail.id
				? 'bg-[var(--bg-tertiary)]'
				: 'hover:bg-[var(--bg-tertiary)]/60'}"
		>
			<span class="w-2 h-2 rounded-full mt-1.5 flex-shrink-0 {fresh ? 'bg-[var(--accent-primary)]' : ''}" aria-hidden="true"></span>
			<span class="min-w-0 flex-1">
				<span class="flex items-baseline justify-between gap-2">
					<span class="text-sm truncate {fresh ? 'font-semibold text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}">
						{mail.from}{#if fresh}<span class="sr-only"> (unread)</span>{/if}
					</span>
					<span class="text-xs tabular-nums flex-shrink-0 {PHASE_TEXT[phaseAt(when.hour).id]}">{when.text}</span>
				</span>
				<span class="block text-sm truncate mt-0.5 {fresh ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}">{mail.subject}</span>
				<span class="block text-xs truncate mt-0.5 text-[var(--text-muted)]">
					{#if mail.state === 'accepted'}You said yes{:else}{mail.body.split('\n').filter(Boolean).slice(1).join(' ') || mail.body}{/if}
				</span>
			</span>
		</button>
	{:else}
		<p class="text-sm text-[var(--text-muted)] text-center px-6 py-10">{FOLDERS.find((f) => f.id === folder)?.empty}</p>
	{/each}
{/snippet}

{#snippet reader(mail: MailView)}
	{@const when = stamp(mail.sentAt)}
	<article class="space-y-5">
		<header>
			<h3 class="text-lg font-semibold text-[var(--text-primary)] leading-snug break-words">{mail.subject}</h3>
			<div class="flex items-center gap-3 mt-3">
				<span class="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-bold flex-shrink-0" aria-hidden="true">
					{mail.from.charAt(0).toUpperCase()}
				</span>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-semibold text-[var(--text-primary)] truncate">{mail.from}</p>
					<p class="text-xs text-[var(--text-secondary)] break-all">{mail.address}</p>
				</div>
				<span class="text-xs tabular-nums flex-shrink-0 self-start mt-0.5 {PHASE_TEXT[phaseAt(when.hour).id]}">{when.text}</span>
			</div>
		</header>

		<p class="text-sm text-[var(--text-primary)] leading-relaxed whitespace-pre-line break-words">{mail.body}</p>

		{#if mail.status || mail.actions.length > 0}
			<div class="p-4 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] space-y-3">
				{#if mail.status}
					<p class="text-xs text-[var(--text-secondary)]">{mail.status}</p>
				{/if}
				{#if mail.actions.length > 0}
					<div class="flex flex-wrap items-center gap-2">
						{#each mail.actions as action (action.id)}
							{#if action.problem}
								<span class="text-sm text-[var(--text-muted)]">{action.problem}</span>
							{:else}
								<button
									type="button"
									onclick={() => press(mail, action)}
									disabled={working}
									class={action.id === 'decline' ? SECONDARY_BUTTON : PRIMARY_BUTTON}
								>
									{action.label}
								</button>
							{/if}
						{/each}
					</div>
				{/if}
			</div>
		{/if}

		<footer class="flex flex-wrap gap-x-5 gap-y-2 pt-3 border-t border-[var(--border-primary)]">
			{#if mail.folder !== 'inbox'}
				<button type="button" class={QUIET} disabled={working} onclick={() => file(mail, 'move', 'inbox')}>
					{mail.folder === 'spam' ? 'Not spam' : 'Move to inbox'}
				</button>
			{/if}
			{#if mail.folder !== 'trash'}
				<button type="button" class={QUIET} disabled={working} onclick={() => file(mail, 'report')}>Report as fake or spam</button>
				<button type="button" class={QUIET} disabled={working} onclick={() => file(mail, 'move', 'trash')}>Delete</button>
			{/if}
		</footer>
	</article>
{/snippet}

{#if wide}
	<div class="h-full flex">
		<nav class="w-44 flex-shrink-0 border-r border-[var(--border-primary)] bg-[var(--bg-secondary)] p-3 space-y-1" aria-label="Folders">
			{#each FOLDERS as f (f.id)}
				{@const count = unreadIn(f.id)}
				<button
					type="button"
					onclick={() => pick(f.id)}
					aria-current={folder === f.id}
					class="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition {folder === f.id
						? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-semibold'
						: 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]/60'}"
				>
					{f.label}
					{#if count > 0}<span class="text-xs tabular-nums">{count}</span>{/if}
				</button>
			{/each}
		</nav>
		<div class="w-80 flex-shrink-0 border-r border-[var(--border-primary)] flex flex-col min-h-0">
			<div class="h-10 px-4 flex items-center justify-between border-b border-[var(--border-primary)] flex-shrink-0">
				<span class="text-xs uppercase tracking-[0.15em] text-[var(--text-muted)]">{shown.length} {shown.length === 1 ? 'mail' : 'mails'}</span>
				{@render folderTools()}
			</div>
			<div class="flex-1 min-h-0 overflow-y-auto">{@render list()}</div>
		</div>
		<div class="flex-1 min-w-0 overflow-y-auto p-6 space-y-4">
			{@render messages()}
			{#if current}
				{@render reader(current)}
			{:else}
				<p class="text-sm text-[var(--text-muted)] text-center py-16">Pick a mail to read.</p>
			{/if}
		</div>
	</div>
{:else}
	<div class="space-y-4 {windowed ? 'h-full overflow-y-auto p-5' : ''}">
		{@render messages()}
		{#if current}
			{#if windowed}
				<button type="button" class={QUIET} onclick={() => goBack()}>‹ Back to {FOLDERS.find((f) => f.id === folder)?.label}</button>
			{/if}
			{@render reader(current)}
		{:else}
			<div class="flex gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-primary)]">
				{#each FOLDERS as f (f.id)}
					{@const count = unreadIn(f.id)}
					<button
						type="button"
						onclick={() => pick(f.id)}
						aria-pressed={folder === f.id}
						class="flex-1 px-2 py-1.5 rounded-lg text-sm transition {folder === f.id
							? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)] font-semibold'
							: 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'}"
					>
						{f.label}{#if count > 0}<span class="ml-1.5 text-xs tabular-nums">{count}</span>{/if}
					</button>
				{/each}
			</div>
			<div class="flex justify-end empty:hidden">{@render folderTools()}</div>
			<div class="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-secondary)] overflow-hidden">{@render list()}</div>
		{/if}
	</div>
{/if}
