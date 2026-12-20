<script lang="ts">
	import type { ComputerNote } from '$lib/server/db/schema';
	import { phaseAt, timeLabel, weekdayLabel } from '$lib/game/clock';
	import { PHASE_TEXT } from '$lib/components/game/tones';
	import { SECONDARY_BUTTON } from '$lib/components/game/buttons';

	/**
	 * Notes: a plain notepad kept on the computer, for plans, names, whatever
	 * you want to remember. The list on the left, the open note on the right;
	 * it saves itself a moment after you stop typing. Nothing here takes time.
	 */
	let { gameId, notes: initial, day }: { gameId: number; notes: ComputerNote[]; day: number } = $props();

	let notes = $state<ComputerNote[]>(initial);
	let openId = $state<number | null>(initial[0]?.id ?? null);
	let title = $state(initial[0]?.title ?? '');
	let body = $state(initial[0]?.body ?? '');
	let dirty = $state(false);
	let saving = $state(false);
	let problem = $state<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function open(note: ComputerNote) {
		flush();
		openId = note.id;
		title = note.title;
		body = note.body;
		dirty = false;
	}

	async function create() {
		flush();
		openId = null;
		title = '';
		body = '';
		dirty = false;
		await save(true);
	}

	function edited() {
		dirty = true;
		clearTimeout(timer);
		timer = setTimeout(() => save(), 800);
	}

	function flush() {
		clearTimeout(timer);
		if (dirty) save();
	}

	async function save(force = false) {
		if ((!dirty && !force) || saving) return;
		saving = true;
		problem = null;
		const sentFor = openId;
		try {
			const response = await fetch(`/api/games/${gameId}/computer/notes`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ noteId: sentFor, title, body })
			});
			const result = await response.json().catch(() => ({}));
			if (!response.ok) {
				problem = result.error ?? "Couldn't save the note";
				return;
			}
			const note = result.note as ComputerNote;
			notes = [note, ...notes.filter((n) => n.id !== note.id)];
			if (openId === sentFor) {
				openId = note.id;
				dirty = false;
			}
		} catch {
			problem = "Couldn't save the note";
		} finally {
			saving = false;
		}
	}

	async function remove() {
		if (openId === null || !confirm('Delete this note?')) return;
		clearTimeout(timer);
		const id = openId;
		const response = await fetch(`/api/games/${gameId}/computer/notes/delete`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ noteId: id })
		});
		if (!response.ok) {
			problem = (await response.json().catch(() => ({}))).error ?? "Couldn't delete the note";
			return;
		}
		notes = notes.filter((n) => n.id !== id);
		const next = notes[0];
		openId = next?.id ?? null;
		title = next?.title ?? '';
		body = next?.body ?? '';
		dirty = false;
	}

	function stamp(note: ComputerNote): string {
		return `${note.day === day ? 'Today' : weekdayLabel(note.day).slice(0, 3)} ${timeLabel(note.hour, note.minute)}`;
	}

	function firstLine(note: ComputerNote): string {
		return note.title.trim() || note.body.trim().split('\n')[0] || 'Empty note';
	}
</script>

<div class="h-full flex">
	<aside class="w-60 flex-shrink-0 border-r border-[var(--border-primary)] flex flex-col bg-[var(--bg-secondary)]">
		<div class="p-3 border-b border-[var(--border-primary)]">
			<button type="button" onclick={create} disabled={saving} class="{SECONDARY_BUTTON} w-full text-sm">New note</button>
		</div>
		<div class="flex-1 min-h-0 overflow-y-auto">
			{#each notes as note (note.id)}
				<button
					type="button"
					onclick={() => open(note)}
					class="w-full text-left px-3 py-2.5 border-b border-[var(--border-primary)] transition {note.id === openId
						? 'bg-[var(--bg-tertiary)]'
						: 'hover:bg-[var(--bg-tertiary)]/60'}"
				>
					<p class="text-sm text-[var(--text-primary)] truncate">{firstLine(note)}</p>
					<p class="text-xs tabular-nums mt-0.5 {PHASE_TEXT[phaseAt(note.hour).id]}">{stamp(note)}</p>
				</button>
			{:else}
				<p class="text-sm text-[var(--text-muted)] text-center px-4 py-8">No notes yet.</p>
			{/each}
		</div>
	</aside>

	<div class="flex-1 min-w-0 flex flex-col">
		{#if openId !== null}
			<div class="flex items-center gap-3 px-5 pt-4">
				<input
					bind:value={title}
					oninput={edited}
					onblur={flush}
					maxlength="120"
					placeholder="Title"
					class="flex-1 min-w-0 bg-transparent text-xl font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
				/>
				<span class="text-xs text-[var(--text-muted)] whitespace-nowrap" role="status">{saving ? 'Saving…' : dirty ? 'Edited' : 'Saved'}</span>
				<button
					type="button"
					onclick={remove}
					class="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--error)] hover:bg-[var(--bg-tertiary)] transition"
					aria-label="Delete note"
					title="Delete note"
				>
					<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
					</svg>
				</button>
			</div>
			{#if problem}
				<p class="px-5 pt-2 text-sm text-[var(--error)]" role="alert">{problem}</p>
			{/if}
			<textarea
				bind:value={body}
				oninput={edited}
				onblur={flush}
				maxlength="20000"
				placeholder="Write something…"
				class="flex-1 min-h-0 resize-none bg-transparent px-5 py-4 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
			></textarea>
		{:else}
			<div class="flex-1 flex items-center justify-center text-sm text-[var(--text-muted)]">
				{problem ?? 'Pick a note, or start a new one.'}
			</div>
		{/if}
	</div>
</div>
