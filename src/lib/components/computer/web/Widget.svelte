<script lang="ts">
	import Search from './Search.svelte';
	import Directory from './Directory.svelte';
	import Cams from './Cams.svelte';
	import Radio from './Radio.svelte';
	import Quiz from './Quiz.svelte';
	import Homepages from './Homepages.svelte';
	import { getBrowser } from './context';

	/** The parts of a page that do something, by name (webService.widget fills in the data). */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let { name, data }: { name: string; data: any } = $props();
	const browser = getBrowser();

	let busy = $state(false);
	let quacked = $state(false);
	let rockName = $state('');

	async function press(what: string, body: object = {}) {
		if (busy) return;
		busy = true;
		const result = await browser.call<{ said: string }>('press', { what, ...body });
		if (result) {
			// The button's line is on the page already
			if (what !== 'button') browser.say(result.said);
			await browser.refresh();
		}
		busy = false;
	}

	const rockState = (days: number) =>
		days < 1 ? 'Settling in. Has not moved.' : days < 3 ? 'Has made friends with the gravel.' : days < 10 ? 'Thinking about something. Will not say what.' : days < 25 ? 'A little warmer on the south side.' : 'Very happy. It looks the same as sad, but we can tell.';
</script>

{#if name === 'search' || name === 'results'}
	<Search {data} />
{:else if name === 'directory'}
	<Directory {data} />
{:else if name === 'cams'}
	<Cams {data} />
{:else if name === 'radio'}
	<Radio />
{:else if name === 'quiz'}
	<Quiz />
{:else if name === 'homepages'}
	<Homepages {data} />
{:else if name === 'duck'}
	<div class="web-panel text-center space-y-3">
		<p class="web-big">🦆</p>
		{#if quacked}
			<div class="space-y-1.5" role="status">
				<p class="web-dim text-sm">Tomorrow, says the duck:</p>
				{#each data.says as line (line)}<p class="text-lg">{line}</p>{/each}
			</div>
		{:else}
			<button type="button" class="web-btn" onclick={() => (quacked = true)}>Ask the duck about tomorrow</button>
		{/if}
	</div>
{:else if name === 'button'}
	<div class="flex flex-col items-center gap-8 py-8 text-center">
		{#if data.done}
			<p class="text-7xl">💍</p>
		{:else}
			<button type="button" class="web-red" aria-label="The button" onclick={() => press('button')}></button>
		{/if}
		<p class="text-xl min-h-16 max-w-md" role="status">{data.line ?? ''}</p>
		{#if data.presses > 0}<p class="web-dim text-sm">Pressed {data.presses} {data.presses === 1 ? 'time' : 'times'}, all of them by you.</p>{/if}
	</div>
{:else if name === 'rock'}
	<div class="web-panel text-center space-y-3">
		<p class="web-big">🪨</p>
		{#if data}
			<p class="text-2xl font-bold">{data.name}</p>
			<p>{rockState(data.days)}</p>
			<p class="web-dim text-sm">Yours {data.days === 0 ? 'since today' : `for ${data.days} ${data.days === 1 ? 'day' : 'days'}`}. Letters go to your email.</p>
		{:else}
			<p>This one is free. It looks like it's waiting for somebody.</p>
			<form class="flex gap-2 max-w-sm mx-auto" onsubmit={(e) => { e.preventDefault(); press('rock', { name: rockName }); }}>
				<input class="web-input" placeholder="Give it a name" aria-label="The rock's name" bind:value={rockName} />
				<button type="submit" class="web-btn" disabled={busy || !rockName.trim()}>Adopt</button>
			</form>
		{/if}
	</div>
{/if}
