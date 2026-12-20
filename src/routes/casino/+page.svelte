<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import CasinoApp from '$lib/components/apps/CasinoApp.svelte';
	import { getLocation } from '$lib/game/city';
	import { CASINO_LOCATION_ID } from '$lib/game/casino';

	// The casino floor: the casino app at the tables (the phone has it too, online)
	let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{getLocation(CASINO_LOCATION_ID).name} · Living Life</title></svelte:head>

<MainLayout user={data.user} currentPath="/casino">
	<CasinoApp {data} />
</MainLayout>
