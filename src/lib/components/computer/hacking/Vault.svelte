<script lang="ts">
	import type { FileView } from '$lib/server/services/hackService';
	import { UNDERTOW_NAME, veil } from '$lib/game/undertow';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import { getCityActions } from '$lib/components/game/cityContext';
	import Decrypt from './Decrypt.svelte';
	import { bad, good, tick } from './sounds.svelte';

	/** Everything you've stolen, to read, and what you can do with it. */
	let {
		gameId,
		files,
		autoDelete
	}: {
		gameId: number;
		files: FileView[];
		/** Files are deleted as soon as they're sold. */
		autoDelete: boolean;
	} = $props();

	const city = getCityActions();

	let openId = $state<number | null>(null);
	// Saved files are out of the way, but what's in them stays true
	let showSaved = $state(false);
	let saved = $derived(files.filter((f) => f.saved));
	let shown = $derived(files.filter((f) => f.saved === showSaved));
	let open = $derived(shown.find((f) => f.id === openId) ?? shown[0] ?? null);
	let outcome = $state<{ id: number; text: string } | null>(null);

	const KIND: Record<FileView['kind'], string> = { secret: 'Private', dump: 'Data', paper: 'Papers', tip: 'Tip' };
	const STATE: Record<FileView['state'], string> = { kept: '', sold: 'Sold', leaked: 'Leaked', paid: 'They paid', refused: "They wouldn't pay" };

	async function use(file: FileView, what: 'sell' | 'leak' | 'blackmail' | 'save' | 'unsave' | 'delete') {
		const who = file.owner ?? 'them';
		const ask = {
			sell: null,
			save: null,
			unsave: null,
			leak: `Put ${who}'s secret online? Everyone will read it, and there's no taking it back. ${who} won't know it was you.`,
			blackmail: `Ask ${who} for ${veil(file.ask ?? 0)} to stay quiet? You ask anonymously. If they pay, they never learn it was you. If they go to the police instead, someone who has your number may work it out.`,
			// No asking: what it does is said under the buttons
			delete: null
		}[what];
		if (ask && !confirm(ask)) return;
		const result = await city.act(`file:${file.id}`, `/api/games/${gameId}/computer/hack/file`, { fileId: file.id, use: what });
		if (!result) return bad();
		good();
		outcome = what === 'delete' || what === 'save' || what === 'unsave' ? null : { id: file.id, text: result.outcome };
	}

	let sold = $derived(files.filter((f) => f.state === 'sold' && !f.saved).length);
	async function clearSold() {
		const result = await city.act('files:sold', `/api/games/${gameId}/computer/hack/file/clear`, {});
		if (!result) return bad();
		good();
	}

	async function setAutoDelete(box: HTMLInputElement) {
		const result = await city.act('files:auto', `/api/games/${gameId}/computer/hack/file/auto`, { on: box.checked });
		if (result) return tick();
		box.checked = autoDelete;
		bad();
	}

	// What a sale made, when the file went with it
	let gone = $derived(outcome && !files.some((f) => f.id === outcome!.id) ? outcome.text : null);

	/** The shape of a file still being decrypted. */
	const SCRAMBLE = '################ ###### ########\n#### ########## ##### ####\n############ ######## #########\n###### #### ##############';
</script>

{#if files.length === 0}
	<div class="h-full flex flex-col items-center justify-center gap-4 p-8">
		{#if gone}<p class="text-sm hack-cyan" role="status">{gone}</p>{/if}
		<p class="text-sm hack-dim text-center max-w-sm">Empty. What you copy off other people's machines ends up here: their messages, their notes, the things they search for at night.</p>
	</div>
{:else}
	<div class="h-full flex flex-col @3xl:flex-row min-h-0">
		<div class="@3xl:w-80 max-h-52 @3xl:max-h-none flex-shrink-0 flex flex-col min-h-0 border-b @3xl:border-b-0 @3xl:border-r border-[var(--hack-line)]">
			{#if saved.length > 0 || showSaved}
				<div class="flex-shrink-0 flex gap-2 px-4 py-2 border-b border-[var(--hack-line)]">
					<button type="button" class="{showSaved ? 'hack-btn-alt' : 'hack-btn'} flex-1" aria-pressed={!showSaved} onclick={() => ((showSaved = false), tick())}>Files ({files.length - saved.length})</button>
					<button type="button" class="{showSaved ? 'hack-btn' : 'hack-btn-alt'} flex-1" aria-pressed={showSaved} onclick={() => ((showSaved = true), tick())}>Saved ({saved.length})</button>
				</div>
			{/if}
			{#if !showSaved}
				<div class="flex-shrink-0 px-4 py-2 space-y-2 border-b border-[var(--hack-line)]">
					<label class="flex items-center gap-2 text-xs hack-dim cursor-pointer" title="Saved files are kept">
						<input type="checkbox" class="w-4 h-4 accent-[var(--hack-green)]" checked={autoDelete} disabled={city.busy() !== null} onchange={(e) => setAutoDelete(e.currentTarget)} />
						Auto-delete sold files
					</label>
					{#if sold > 0}
						<button type="button" class="hack-btn-alt hack-btn-danger w-full" disabled={city.busy() !== null} onclick={clearSold}>Delete sold files ({sold})</button>
					{/if}
				</div>
			{/if}
			<ul class="flex-1 min-h-0 overflow-y-auto">
				{#each shown as file (file.id)}
					<li>
						<button
							type="button"
							onclick={() => {
								tick();
								openId = file.id;
							}}
							aria-current={open?.id === file.id}
							class="w-full flex items-center gap-3 px-4 py-2.5 text-left border-b border-[var(--hack-line)]/50 {open?.id === file.id ? 'bg-[var(--hack-green)]/15' : 'hover:bg-[var(--hack-green)]/7'}"
						>
							{#if file.image}
								<img src={file.image} alt="" class="hack-photo w-9 h-9 rounded object-cover object-top flex-shrink-0" />
							{:else}
								<span class="w-9 h-9 rounded border border-[var(--hack-line)] flex items-center justify-center text-xs hack-dim flex-shrink-0">{KIND[file.kind].slice(0, 1)}</span>
							{/if}
							<span class="min-w-0 flex-1">
								<span class="block text-sm truncate {file.state === 'kept' ? 'hack-green' : 'hack-dim'}">{file.title}</span>
								<span class="block text-xs hack-dim truncate">{file.owner ?? UNDERTOW_NAME} · day {file.day}</span>
							</span>
							{#if file.pending}
								<span class="text-[0.65rem] hack-amber hack-pulse tabular-nums">{file.readyAt ? `${weekdayLabel(file.readyAt.day).slice(0, 3)} ${timeLabel(file.readyAt.hour, file.readyAt.minute)}` : 'decrypting'}</span>
							{:else if file.state !== 'kept'}
								<span class="text-[0.65rem] hack-dim">{STATE[file.state]}</span>
							{/if}
						</button>
					</li>
				{:else}
					<li class="px-4 py-3 text-sm hack-dim">{showSaved ? 'Nothing saved.' : 'Everything is saved.'}</li>
				{/each}
			</ul>
		</div>
		{#if open}
			<div class="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
				{#if gone}<p class="text-sm hack-cyan" role="status">{gone}</p>{/if}
				<div class="flex items-start gap-4">
					{#if open.image}<img src={open.image} alt="" class="hack-photo w-16 h-16 rounded object-cover object-top" />{/if}
					<div class="min-w-0">
						<p class="hack-heading">{KIND[open.kind]}{open.owner ? ` · ${open.owner}` : ''}</p>
						<h3 class="text-lg font-bold hack-green">{open.title}</h3>
					</div>
				</div>
				{#key `${open.id}:${open.pending}`}
					{#if open.pending}
						<div class="hack-panel p-4 text-sm hack-dim">
							<Decrypt endless text={SCRAMBLE} />
						</div>
						<p class="text-xs hack-amber" role="status">{open.readyAt ? `Decrypting. Done on ${weekdayLabel(open.readyAt.day)} at ${timeLabel(open.readyAt.hour, open.readyAt.minute)}. You can leave it running.` : 'Decrypting. Almost done.'}</p>
					{:else}
						{#if open.photo}
							<img src={open.photo} alt="Stolen from {open.owner}" class="max-w-full max-h-[32rem] rounded border border-[var(--hack-line)]" />
						{:else if open.photo === null}
							<p class="text-xs hack-amber">The picture is corrupted. Only what was saved with it is left.</p>
						{/if}
						<div class="hack-panel p-4 text-sm leading-relaxed"><Decrypt text={open.body} /></div>
					{/if}
				{/key}
				{#if outcome?.id === open.id}
					<p class="text-sm hack-cyan" role="status">{outcome.text}</p>
				{:else if open.state !== 'kept'}
					<p class="text-sm hack-dim">{STATE[open.state]}.</p>
				{/if}
				{#if !open.pending}
					<div class="flex flex-wrap gap-2">
						{#if open.price !== null}
							<button type="button" class="hack-btn" disabled={city.busy() !== null} onclick={() => use(open!, 'sell')}>Sell for {veil(open.price)}</button>
						{/if}
						{#if open.ask !== null}
							<button type="button" class="hack-btn-alt" disabled={city.busy() !== null} onclick={() => use(open!, 'blackmail')}>Ask them for {veil(open.ask)}</button>
							<button type="button" class="hack-btn-alt" disabled={city.busy() !== null} onclick={() => use(open!, 'leak')}>Leak it</button>
						{/if}
						<button type="button" class="hack-btn-alt" disabled={city.busy() !== null} onclick={() => use(open!, open!.saved ? 'unsave' : 'save')}>{open.saved ? 'Unsave' : 'Save'}</button>
						<button type="button" class="hack-btn-alt hack-btn-danger" disabled={city.busy() !== null} onclick={() => use(open!, 'delete')}>Delete</button>
					</div>
					{#if open.kind === 'secret'}<p class="text-xs hack-dim">Delete it and the secret stops being true. Save it to keep it.</p>{/if}
					{#if open.ask !== null}
						<p class="text-xs hack-dim">Asking and leaking are both anonymous. If they won't pay, though, someone who has your number may work out it was you.</p>
						<p class="text-xs hack-dim">Or keep it to yourself. It's true, so bring it up with {open.owner} and see what happens.</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
{/if}
