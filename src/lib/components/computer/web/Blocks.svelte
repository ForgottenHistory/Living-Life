<script lang="ts">
	import type { Block } from '$lib/game/web';
	import { getLocation, sceneImage } from '$lib/game/city';
	import { PHASES } from '$lib/game/clock';
	import { getBrowser } from './context';
	import Blocks from './Blocks.svelte';
	import Spans from './Spans.svelte';
	import Board from './Board.svelte';
	import Widget from './Widget.svelte';

	/** What's on a page, top to bottom. `hour` picks the light in its pictures. */
	let { blocks, hour }: { blocks: Block[]; hour: number } = $props();
	const browser = getBrowser();

	let busy = $state(false);
	let answer = $state('');
	let said = $state<string | null>(null);

	const picture = (place: string, phase: string | null) => sceneImage(getLocation(place), PHASES.find((p) => p.id === phase)?.start ?? hour);

	async function press(what: string, body: object) {
		if (busy) return;
		busy = true;
		const result = await browser.call<{ said: string }>('press', { what, ...body });
		if (result) {
			browser.say(result.said);
			await browser.refresh();
		}
		busy = false;
	}

	async function ask(event: SubmitEvent, key: string) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		const result = await browser.call<{ said: string; to: string | null }>('answer', { key, answer });
		busy = false;
		if (!result) return;
		said = result.said;
		if (result.to) browser.go(result.to);
	}
</script>

{#each blocks as block, i (i)}
	{#if block.t === 'h'}
		<svelte:element this={block.level === 1 ? 'h2' : 'h3'} class={block.level === 1 ? 'web-h1' : 'web-h2'}><Spans spans={block.spans} /></svelte:element>
	{:else if block.t === 'p'}
		<p class="web-copy"><Spans spans={block.spans} /></p>
	{:else if block.t === 'quote'}
		<blockquote class="web-copy pl-4 border-l-4 border-[var(--w-line)] web-dim"><Spans spans={block.spans} /></blockquote>
	{:else if block.t === 'list'}
		<ul class="web-copy list-disc pl-6 space-y-1">
			{#each block.items as item, n (n)}<li><Spans spans={item} /></li>{/each}
		</ul>
	{:else if block.t === 'links'}
		<ul class="web-copy space-y-2">
			{#each block.items as link, n (n)}
				<li>
					<button type="button" class="web-link font-bold" title={link.to} onclick={() => browser.go(link.to)}>{link.label}</button>
					{#if link.note}<span class="web-dim">&#32;· {link.note}</span>{/if}
				</li>
			{/each}
		</ul>
	{:else if block.t === 'table'}
		<div class="overflow-x-auto">
			<table class="web-table">
				<tbody>
					{#each block.rows as row, n (n)}
						<tr>
							{#each row as cell, c (c)}
								{#if n === 0 && block.rows.length > 2}<th><Spans spans={cell} /></th>{:else}<td><Spans spans={cell} /></td>{/if}
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{:else if block.t === 'shout'}
		<div class="web-shout"><span>{block.text}</span></div>
	{:else if block.t === 'sign'}
		<p class="web-panel web-copy"><Spans spans={block.spans} /></p>
	{:else if block.t === 'post'}
		<div class="web-panel web-copy">
			<p class="text-sm font-bold">{block.who}{#if block.when}<span class="web-dim font-normal">&#32;· {block.when}</span>{/if}</p>
			<p><Spans spans={block.spans} /></p>
		</div>
	{:else if block.t === 'items'}
		<div class="grid gap-3 @xl:grid-cols-2">
			{#each block.items as item, n (n)}
				<div class="web-panel">
					<div class="flex items-baseline justify-between gap-3">
						<p class="font-bold">{item.name}</p>
						{#if item.price}<p class="font-bold whitespace-nowrap text-[var(--w-link)]">{item.price}</p>{/if}
					</div>
					{#if item.text}<p class="web-copy text-[0.95rem] web-dim">{item.text}</p>{/if}
				</div>
			{/each}
		</div>
	{:else if block.t === 'big'}
		<p class="web-big">{block.text}</p>
	{:else if block.t === 'pic'}
		<figure>
			<img src={picture(block.place, block.phase)} alt={block.caption} class="w-full border-4 border-[var(--w-panel)] outline outline-1 outline-[var(--w-line)]" />
			{#if block.caption}<figcaption class="web-dim text-sm mt-1.5">{block.caption}</figcaption>{/if}
		</figure>
	{:else if block.t === 'code'}
		<pre class="web-code">{block.lines.join('\n')}</pre>
	{:else if block.t === 'counter'}
		<p class="flex items-center gap-2 web-dim text-sm">
			Visitors
			<span class="web-counter">{#each block.digits.padStart(6, '0') as digit, n (n)}<span>{digit}</span>{/each}</span>
		</p>
	{:else if block.t === 'rule'}
		<hr class="web-rule border-[var(--w-line)]" />
	{:else if block.t === 'split'}
		<div class="grid @2xl:grid-cols-2 gap-6">
			<div class="flex flex-col gap-4 min-w-0"><Blocks blocks={block.left} {hour} /></div>
			<div class="flex flex-col gap-4 min-w-0 @2xl:border-l-4 border-dashed border-[var(--w-line)] @2xl:pl-6"><Blocks blocks={block.right} {hour} /></div>
		</div>
	{:else if block.t === 'claim'}
		<button type="button" class="web-btn self-start" disabled={busy} onclick={() => press('claim', { key: block.key })}>{block.label}</button>
	{:else if block.t === 'ask'}
		<form class="space-y-3" onsubmit={(e) => ask(e, block.key)}>
			<label class="block font-bold" for="web-ask-{block.key}">{block.question}</label>
			<div class="flex gap-2">
				<input id="web-ask-{block.key}" class="web-input" bind:value={answer} autocomplete="off" />
				<button type="submit" class="web-btn" disabled={busy || !answer.trim()}>Say it</button>
			</div>
			{#if said}<p role="status">{said}</p>{/if}
		</form>
	{:else if block.t === 'snail'}
		{#if block.found}
			<p class="web-dim text-sm">🐌 You found her here.</p>
		{:else}
			<button type="button" class="web-snail self-start mt-6" aria-label="A snail" disabled={busy} onclick={() => press('snail', { address: browser.address() })}>🐌</button>
		{/if}
	{:else if block.t === 'board'}
		{#if block.data}<Board board={block.data} />{/if}
	{:else if block.t === 'widget'}
		<Widget name={block.name} data={block.data} />
	{/if}
{/each}
