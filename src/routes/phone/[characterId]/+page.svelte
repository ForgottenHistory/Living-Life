<script lang="ts">
	import type { PageData } from './$types';
	import MainLayout from '$lib/components/MainLayout.svelte';
	import TextThread from '$lib/components/apps/TextThread.svelte';

	let { data }: { data: PageData } = $props();
</script>

<MainLayout user={data.user} currentPath="/phone/{data.character.id}">
	{#key data.conversationId}
		<TextThread {data} />
	{/key}
</MainLayout>
