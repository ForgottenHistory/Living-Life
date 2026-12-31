<script lang="ts">
	import { getBrowser } from './context';

	/** Norbert's list: every site he'll vouch for, and how much of the web you've seen. */
	interface Entry {
		address: string;
		title: string;
		blurb: string;
		been: boolean;
	}
	let {
		data
	}: {
		data: { sections: { label: string; sites: Entry[] }[]; found: number; total: number; unlisted: { found: Entry[]; total: number }; uncharted: number };
	} = $props();
	const browser = getBrowser();
</script>

{#snippet entry(site: Entry)}
	<li>
		<button type="button" class="web-link font-bold" title={site.address} onclick={() => browser.go(site.address)}>{site.title}</button>
		{#if !site.been}<span class="text-sm font-bold text-[var(--w-accent)]">&#32;new to you</span>{/if}
		{#if site.blurb}<p class="web-dim">{site.blurb}</p>{/if}
	</li>
{/snippet}

<p class="web-panel text-center">
	You've been to <strong>{data.found} of {data.total}</strong> sites I know about{#if data.uncharted > 0}, and <strong>{data.uncharted}</strong> I'd never heard of{/if}.
</p>
{#each data.sections as section (section.label)}
	<h2 class="web-h1">{section.label}</h2>
	<ul class="grid gap-x-8 gap-y-3 @2xl:grid-cols-2">
		{#each section.sites as site (site.address)}{@render entry(site)}{/each}
	</ul>
{/each}
<h2 class="web-h1">Not on the list</h2>
<p>There are {data.unlisted.total} more that I know of and won't list. {data.unlisted.found.length > 0 ? "You've found these:" : "You haven't found any of them. Good."}</p>
{#if data.unlisted.found.length > 0}
	<ul class="space-y-1">{#each data.unlisted.found as site (site.address)}{@render entry(site)}{/each}</ul>
{/if}
