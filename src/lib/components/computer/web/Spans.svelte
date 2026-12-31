<script lang="ts">
	import type { Span } from '$lib/game/web';
	import { getBrowser } from './context';

	/** A line of a page: words, and links to other pages. */
	let { spans }: { spans: Span[] } = $props();
	const browser = getBrowser();
</script>

{#each spans as span, i (i)}{#if span.to}<button type="button" class="web-link" title={span.to} onclick={() => browser.go(span.to!)}>{span.text}</button>{:else if span.bold}<strong>{span.text}</strong>{:else if span.italic}<em>{span.text}</em>{:else if span.struck}<s>{span.text}</s>{:else}{span.text}{/if}{/each}
