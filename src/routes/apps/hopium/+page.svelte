<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import HopiumApp from '$lib/components/apps/HopiumApp.svelte';

	// The page is the app on its own; the phone shows the same component
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>Hopium · Living Life</title></svelte:head>

<MainLayout user={data.user} currentPath="/apps/hopium">
	<HopiumApp {data} />
</MainLayout>
