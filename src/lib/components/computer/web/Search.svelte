<script lang="ts">
	import type { WebLink } from '$lib/game/web';
	import { getBrowser } from './context';

	/** Fetch: the box on its front page, and what a search brings back. The rest of the web is asked for once the first hits are up. */
	type Hit = WebLink & { note: string };
	let {
		data
	}: {
		data: { fresh?: { address: string; who: string; text: string; when: string }[]; query?: string; hits?: Hit[] };
	} = $props();
	const browser = getBrowser();

	let typed = $derived(data.query ?? '');
	let looking = $state(false);
	let deeper = $state<Hit[] | null>(null);


	// Once per search: the page is another one when the query changes
	let asked = '';
	$effect(() => {
		const query = data.query;
		if (!query || asked === query) return;
		asked = query;
		deeper = null;
		looking = true;
		browser.call<{ results: Hit[] }>('deeper', { address: browser.address() }).then((result) => {
			if (asked !== query) return;
			looking = false;
			deeper = result?.results ?? null;
		});
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (typed.trim()) browser.go(`?${typed}`);
	}

	const TRY = ['pigeons', 'lost gloves', 'how to be brave', 'haunted lift', 'soup'];
</script>

{#snippet results(hits: Hit[])}
	{#each hits as hit (hit.address)}
		<div>
			<p class="web-dim text-sm">{hit.address}</p>
			<button type="button" class="web-link text-xl" onclick={() => browser.go(hit.address)}>{hit.title}</button>
			{#if hit.note}<p>{hit.note}</p>{/if}
		</div>
	{/each}
{/snippet}

<form class="flex gap-2" onsubmit={submit} role="search">
	<input class="web-input" placeholder="What should Biscuit bring you?" aria-label="Search the web" bind:value={typed} />
	<button type="submit" class="web-btn" disabled={!typed.trim()}>Fetch</button>
</form>

{#if data.query}
	<div class="space-y-5 pt-2">
		{@render results(data.hits ?? [])}
		{#if deeper}{@render results(deeper)}{/if}
		{#if looking}
			<p class="web-dim" role="status">🐕 Biscuit is still out looking…</p>
		{:else if (data.hits ?? []).length === 0 && !deeper?.length}
			<p>Biscuit came back with a stick. Try other words.</p>
		{/if}
	</div>
{:else}
	<p class="web-dim">
		People also threw:
		{#each TRY as word, i (word)}<button type="button" class="web-link" onclick={() => browser.go(`?${word}`)}>{word}</button>{i < TRY.length - 1 ? ', ' : ''}{/each}
	</p>
	{#if data.fresh && data.fresh.length > 0}
		<h2 class="web-h2">New on the web</h2>
		<ul class="space-y-2">
			{#each data.fresh as item, i (i)}
				<li>
					<strong>{item.who}</strong> on <button type="button" class="web-link" onclick={() => browser.go(item.address)}>{item.address}</button><span class="web-dim">&#32;· {item.when}</span>
					<p class="line-clamp-2">{item.text}</p>
				</li>
			{/each}
		</ul>
	{/if}
	<p>
		Don't know what you want? <button type="button" class="web-link" onclick={() => browser.go('repository.city')}>Norbert's list</button> is a good place to start. Or type an address nobody's told you about, and see if it's there.
	</p>
{/if}
