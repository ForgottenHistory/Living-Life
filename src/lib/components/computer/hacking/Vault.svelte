<script lang="ts">
	import type { FileView } from '$lib/server/services/hackService';
	import { UNDERTOW_NAME, veil } from '$lib/game/undertow';
	import { timeLabel, weekdayLabel } from '$lib/game/clock';
	import { getCityActions } from '$lib/components/game/cityContext';
	import Decrypt from './Decrypt.svelte';
	import { bad, good, tick } from './sounds.svelte';

	/** Everything you've stolen, to read, and what you can do with it. */
	let { gameId, files }: { gameId: number; files: FileView[] } = $props();

	const city = getCityActions();

	let openId = $state<number | null>(null);
	let open = $derived(files.find((f) => f.id === openId) ?? files[0] ?? null);
	let outcome = $state<{ id: number; text: string } | null>(null);

	const KIND: Record<FileView['kind'], string> = { secret: 'Private', dump: 'Data', paper: 'Papers', tip: 'Tip' };
	const STATE: Record<FileView['state'], string> = { kept: '', sold: 'Sold', leaked: 'Leaked', paid: 'They paid', refused: "They wouldn't pay" };

	async function use(file: FileView, what: 'sell' | 'leak' | 'blackmail' | 'delete') {
		const who = file.owner ?? 'them';
		const ask = {
			sell: null,
			leak: `Put ${who}'s secret online? Everyone will read it, and there's no taking it back. ${who} won't know it was you.`,
			blackmail: `Ask ${who} for ${veil(file.ask ?? 0)} to stay quiet? You ask anonymously. If they pay, they never learn it was you. If they go to the police instead, someone who has your number may work it out.`,
			delete: 'Delete this file?'
		}[what];
		if (ask && !confirm(ask)) return;
		const result = await city.act(`file:${file.id}`, `/api/games/${gameId}/computer/hack/file`, { fileId: file.id, use: what });
		if (!result) return bad();
		good();
		outcome = what === 'delete' ? null : { id: file.id, text: result.outcome };
	}

	let sold = $derived(files.filter((f) => f.state === 'sold').length);
	async function clearSold() {
		if (!confirm(`Delete ${sold === 1 ? 'the file' : `all ${sold} files`} you've sold?`)) return;
		const result = await city.act('files:sold', `/api/games/${gameId}/computer/hack/file/clear`, {});
		if (!result) return bad();
		good();
	}

	/** The shape of a file still being decrypted. */
	const SCRAMBLE = '################ ###### ########\n#### ########## ##### ####\n############ ######## #########\n###### #### ##############';
</script>

{#if files.length === 0}
	<div class="h-full flex items-center justify-center p-8">
		<p class="text-sm hack-dim text-center max-w-sm">Empty. What you copy off other people's machines ends up here: their messages, their notes, the things they search for at night.</p>
	</div>
{:else}
	<div class="h-full flex flex-col @3xl:flex-row min-h-0">
		<div class="@3xl:w-80 max-h-52 @3xl:max-h-none flex-shrink-0 flex flex-col min-h-0 border-b @3xl:border-b-0 @3xl:border-r border-[var(--hack-line)]">
			{#if sold > 0}
				<div class="flex-shrink-0 px-4 py-2 border-b border-[var(--hack-line)]">
					<button type="button" class="hack-btn-alt hack-btn-danger w-full" disabled={city.busy() !== null} onclick={clearSold}>Delete sold files ({sold})</button>
				</div>
			{/if}
			<ul class="flex-1 min-h-0 overflow-y-auto">
				{#each files as file (file.id)}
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
				{/each}
			</ul>
		</div>
		{#if open}
			<div class="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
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
						{#if open.secret}
							<div class="border-l-2 border-[var(--hack-amber)] pl-3">
								<p class="hack-heading">What it gives away</p>
								<p class="text-sm hack-amber mt-1"><Decrypt text={open.secret} ms={700} /></p>
							</div>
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
						<button type="button" class="hack-btn-alt hack-btn-danger" disabled={city.busy() !== null} onclick={() => use(open!, 'delete')}>Delete</button>
					</div>
					{#if open.ask !== null}
						<p class="text-xs hack-dim">Asking and leaking are both anonymous. If they won't pay, though, someone who has your number may work out it was you.</p>
						<p class="text-xs hack-dim">Or keep it to yourself. It's true, so bring it up with {open.owner} and see what happens.</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
{/if}
