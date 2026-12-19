<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { registerPlaces } from '$lib/game/city';
	import type { LayoutData } from './$types';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();

	// Characters' own places are locations (city.ts' registry): registered before
	// the page below looks any up, and again when the layout's data reloads.
	// svelte-ignore state_referenced_locally
	registerPlaces(data.places);
	$effect.pre(() => registerPlaces(data.places));
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
