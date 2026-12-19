<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import type { PhoneData } from '$lib/server/phoneData';
	import { getPhoneCache, setPhoneCache } from '$lib/stores/phone';
	import PhoneBody from './PhoneBody.svelte';

	/**
	 * Your phone, on every page of the game (MainLayout puts it there). This
	 * part keeps what it shows up to date; PhoneBody is the phone itself.
	 * Nothing is drawn without an active life.
	 */
	let {
		anchor
	}: {
		/**
		 * Where along the bottom edge it peeks up (the city page gives this, and
		 * keeps it clear of Do here). Without one it stays out of sight behind a
		 * tab on the right edge, so it never covers a chat's input.
		 */
		anchor?: string;
	} = $props();

	// The last answer at once, then fetched again whenever the page's own data
	// changes (every action ends in one) and when a text arrives
	let data = $state<PhoneData | null>(getPhoneCache());

	async function load() {
		try {
			const response = await fetch('/api/phone-home');
			if (!response.ok) return;
			data = (await response.json()).phone ?? null;
			setPhoneCache(data);
		} catch (error) {
			console.error('Failed to load the phone:', error);
		}
	}

	$effect(() => {
		void page.data;
		load();
	});

	onMount(() => {
		window.addEventListener('contactsUpdated', load);
		return () => window.removeEventListener('contactsUpdated', load);
	});
</script>

{#if data}
	<PhoneBody {data} anchor={anchor ?? 'right-4'} handle={anchor ? 'peek' : 'tab'} />
{/if}
