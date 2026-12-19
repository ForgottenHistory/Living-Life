<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import LensApp from '$lib/components/apps/LensApp.svelte';
	import { SOCIAL_APP_NAME } from '$lib/game/apps';

	// The page is the app on its own; the phone shows the same component
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{SOCIAL_APP_NAME} · Living Life</title></svelte:head>

<MainLayout user={data.user} currentPath="/apps/social">
	<LensApp {data} />
</MainLayout>
