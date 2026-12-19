<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import MarketsApp from '$lib/components/apps/MarketsApp.svelte';

	// The page is the app on its own; the phone shows the same component
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>Markets · Living Life</title></svelte:head>

<MainLayout user={data.user} currentPath="/markets">
	<MarketsApp {data} />
</MainLayout>
