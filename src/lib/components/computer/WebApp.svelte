<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import type { Game } from '$lib/server/db/schema';
	import { WEB_HOME, searchAddress, slug, toAddress, type WebPageView, type WebShelf } from '$lib/game/web';
	import { getCityActions } from '$lib/components/game/cityContext';
	import Blocks from './web/Blocks.svelte';
	import { setBrowser } from './web/context';
	import { STATIONS, radio, stop } from './web/stations.svelte';

	/**
	 * Wander, the web browser: an address bar that takes an address or a
	 * search, back and forward, bookmarks, history and the page's source. Pages
	 * come from webService; a new one takes a couple of game minutes, going
	 * back takes none.
	 */
	let { game }: { game: Game } = $props();
	const city = getCityActions();

	let page = $state<WebPageView | null>(null);
	let shelf = $state<WebShelf>({ bookmarks: [], history: [] });
	let typed = $state('');
	/** Where you've been in this window, and where in it you are. */
	let trail = $state<string[]>([]);
	let at = $state(-1);
	let loading = $state<string | null>(null);
	let failed = $state<{ address: string; error: string } | null>(null);
	let said = $state<string | null>(null);
	let panel = $state<'source' | 'shelf' | null>(null);
	let view = $state<HTMLElement | null>(null);

	let here = $derived(failed?.address ?? page?.address ?? '');
	let bookmarked = $derived(shelf.bookmarks.some((b) => b.address === here));
	let station = $derived(STATIONS.find((s) => s.id === radio.station));

	async function request(action: string, body: object): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
		try {
			const response = await fetch(`/api/games/${game.id}/computer/web/${action}`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			const data = await response.json().catch(() => ({}));
			return response.ok ? { ok: true, data } : { ok: false, error: data.error ?? 'Something went wrong' };
		} catch {
			return { ok: false, error: 'Network error. Please try again.' };
		}
	}

	let sayTimer: ReturnType<typeof setTimeout> | undefined;
	function say(text: string) {
		said = text;
		clearTimeout(sayTimer);
		sayTimer = setTimeout(() => (said = null), 7000);
	}

	async function call<T>(action: string, body: object): Promise<T | null> {
		const result = await request(action, body);
		if (!result.ok) {
			say(result.error);
			return null;
		}
		// Money and mail can have changed; more results for a search can't have
		if (action !== 'deeper') invalidateAll();
		return result.data as T;
	}

	/** Only the last page asked for is shown: a slow one that comes in late isn't. */
	let turn = 0;

	interface Landed {
		game: Game;
		page: WebPageView;
		shelf: WebShelf;
		passedOut: number | null;
		learned: string[];
	}

	async function load(address: string, { quiet = false, keepScroll = false } = {}): Promise<void> {
		const mine = ++turn;
		loading = address;
		if (!keepScroll) typed = address;
		const result = await request('go', { address, quiet });
		if (mine !== turn) return;
		loading = null;
		if (!result.ok) {
			if (keepScroll) say(result.error);
			else failed = { address, error: result.error };
			return;
		}
		const landed = result.data as Landed;
		failed = null;
		page = landed.page;
		shelf = landed.shelf;
		if (!keepScroll) {
			said = null;
			panel = null;
			await tick();
			view?.scrollTo(0, 0);
		}
		if (landed.learned.length > 0) say(`You learned something. ${landed.learned.join(', ')} went up a little.`);
		city.setNotice(city.passedOutNotice(landed));
		if (!quiet) invalidateAll();
	}

	/** Go to an address, or search for anything that isn't one. */
	function go(text: string) {
		const target = (text.startsWith('?') ? null : toAddress(text, page?.address)) ?? (slug(text) ? searchAddress(text) : null);
		if (!target) return;
		trail = [...trail.slice(0, at + 1), target];
		at = trail.length - 1;
		return load(target);
	}

	function step(by: number) {
		if (!trail[at + by]) return;
		at += by;
		load(trail[at], { quiet: true });
	}

	const refresh = () => (page ? load(page.address, { quiet: true, keepScroll: true }) : Promise.resolve());

	async function takeMeSomewhere() {
		const result = await call<{ address: string }>('lost', {});
		if (result) go(result.address);
	}

	async function star() {
		const result = await call<{ shelf: WebShelf }>('bookmark', { address: here, on: !bookmarked });
		if (result) shelf = result.shelf;
	}

	setBrowser({ go, refresh, call, say, address: () => page?.address ?? '' });

	// Somebody's writing an answer: look again until it's there, less and less often
	$effect(() => {
		if (!page?.waiting || loading) return;
		const address = page.address;
		const timer = setTimeout(() => {
			waited++;
			if (page?.address === address) refresh();
		}, 3000 + waited * 1500);
		return () => clearTimeout(timer);
	});
	let waited = 0;
	$effect(() => {
		void page?.address;
		waited = 0;
	});

	onMount(async () => {
		const opened = await request('open', {});
		if (opened.ok) shelf = (opened.data as { shelf: WebShelf }).shelf;
		go(WEB_HOME);
	});
	onDestroy(() => {
		clearTimeout(sayTimer);
		stop();
	});

	const BAR = 'w-9 h-9 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] disabled:opacity-35 disabled:hover:bg-transparent transition';
</script>

{#snippet icon(d: string, fill = false)}
	<svg class="w-5 h-5" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" {d} /></svg>
{/snippet}

<div class="h-full flex flex-col bg-[var(--bg-primary)]">
	<div class="flex items-center gap-1 px-2 py-2 border-b border-[var(--border-primary)] bg-[var(--bg-secondary)]">
		<button type="button" class={BAR} disabled={at <= 0} onclick={() => step(-1)} aria-label="Back" title="Back">{@render icon('M15 19l-7-7 7-7')}</button>
		<button type="button" class={BAR} disabled={at >= trail.length - 1} onclick={() => step(1)} aria-label="Forward" title="Forward">{@render icon('M9 5l7 7-7 7')}</button>
		<button type="button" class={BAR} onclick={() => go(WEB_HOME)} aria-label="Home" title="Home">{@render icon('M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10')}</button>
		<form
			class="flex-1 min-w-0 relative"
			onsubmit={(e) => {
				e.preventDefault();
				(document.activeElement as HTMLElement | null)?.blur();
				go(typed);
			}}
		>
			<input
				class="w-full h-9 pl-4 pr-10 rounded-full bg-[var(--bg-primary)] border border-[var(--border-primary)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
				aria-label="Address"
				placeholder="Type an address, or search"
				spellcheck="false"
				autocomplete="off"
				bind:value={typed}
				onfocus={(e) => e.currentTarget.select()}
			/>
			<button
				type="button"
				class="absolute right-1.5 top-1 w-7 h-7 inline-flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
				disabled={!page || !!failed || !!loading}
				onclick={star}
				aria-pressed={bookmarked}
				aria-label={bookmarked ? 'Remove the bookmark' : 'Bookmark this page'}
				title={bookmarked ? 'Remove the bookmark' : 'Bookmark this page'}
			>
				{@render icon('M11.500 3.600l2.500 5.100 5.600.800-4 4 .900 5.600-5-2.700-5 2.700.900-5.600-4-4 5.600-.800z', bookmarked)}
			</button>
		</form>
		<button
			type="button"
			class="h-9 px-3 flex-shrink-0 rounded-lg text-sm font-semibold bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)] text-[var(--on-accent)] hover:opacity-90 disabled:opacity-50 transition"
			disabled={!!loading}
			onclick={takeMeSomewhere}
			title="Go somewhere you haven't been"
		>
			Take me somewhere
		</button>
		<button type="button" class="{BAR} {panel === 'shelf' ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]' : ''}" onclick={() => (panel = panel === 'shelf' ? null : 'shelf')} aria-pressed={panel === 'shelf'} aria-label="Bookmarks and history" title="Bookmarks and history">{@render icon('M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z')}</button>
		<button type="button" class="{BAR} {panel === 'source' ? 'bg-[var(--bg-tertiary)] text-[var(--text-primary)]' : ''}" disabled={!page} onclick={() => (panel = panel === 'source' ? null : 'source')} aria-pressed={panel === 'source'} aria-label="View source" title="View source">{@render icon('M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4')}</button>
	</div>

	<div class="relative flex-1 min-h-0">
		{#if loading}{#key loading}<div class="absolute inset-x-0 top-0 z-10" role="status" aria-label="Loading {loading}"><div class="web-loading"></div></div>{/key}{/if}

		<div class="h-full overflow-y-auto @container select-text" bind:this={view}>
			{#if failed}
				<div class="web-page web-plain">
					<div class="web-body">
						<h1 class="web-title">This page didn't open</h1>
						<p>{failed.error}</p>
						<p><button type="button" class="web-btn" disabled={!!loading} onclick={() => load(failed!.address)}>Try again</button></p>
					</div>
				</div>
			{:else if page}
				{#key page.address}
					<div class="web-page web-{page.look} {loading && loading !== page.address ? 'opacity-60' : ''} transition-opacity">
						<div class="web-body">
							<header class="web-head space-y-1.5">
								<h1 class="web-title">{page.title}</h1>
								{#if page.tagline}<p class="web-dim">{page.tagline}</p>{/if}
							</header>
							<Blocks blocks={page.blocks} hour={game.hour} />
						</div>
					</div>
				{/key}
			{/if}
		</div>

		{#if panel && page}
			<div class="absolute inset-y-0 right-0 w-full max-w-md overflow-y-auto border-l border-[var(--border-secondary)] bg-[var(--bg-secondary)] p-4 select-text">
				{#if panel === 'source'}
					<h2 class="text-sm font-semibold text-[var(--text-primary)] mb-3">Source of {page.address}</h2>
					<pre class="text-xs leading-relaxed whitespace-pre-wrap break-words font-mono text-[var(--text-secondary)]">{#each page.source.split('\n') as line, i (i)}<span class={line.trim().startsWith('//') ? 'text-[var(--success)]' : ''}>{line}&#10;</span>{/each}</pre>
				{:else}
					{#each [{ label: 'Bookmarks', links: shelf.bookmarks, none: 'Nothing yet. The star in the address bar keeps a page here.' }, { label: 'History', links: shelf.history, none: 'You have not been anywhere yet.' }] as part (part.label)}
						<h2 class="text-sm font-semibold text-[var(--text-primary)] mb-2 not-first:mt-6">{part.label}</h2>
						{#each part.links as link (link.address)}
							<button type="button" class="w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left hover:bg-[var(--bg-tertiary)] transition" onclick={() => go(link.address)}>
								<span class="text-lg leading-none">{link.emoji}</span>
								<span class="min-w-0">
									<span class="block text-sm text-[var(--text-primary)] truncate">{link.title}</span>
									<span class="block text-xs text-[var(--text-muted)] truncate">{link.address}{'when' in link ? ` · ${link.when}` : ''}</span>
								</span>
							</button>
						{:else}
							<p class="text-sm text-[var(--text-muted)]">{part.none}</p>
						{/each}
					{/each}
				{/if}
			</div>
		{/if}

		{#if said}
			<p class="absolute left-1/2 -translate-x-1/2 bottom-4 z-20 max-w-[90%] px-4 py-2.5 rounded-xl border border-[var(--border-secondary)] bg-[var(--bg-secondary)] text-sm text-[var(--text-primary)] shadow-[0_12px_32px_-8px_var(--bg-primary)]" role="status">{said}</p>
		{/if}
	</div>

	{#if station || loading}
		<div class="flex items-center gap-3 px-4 h-9 border-t border-[var(--border-primary)] bg-[var(--bg-secondary)] text-xs text-[var(--text-secondary)]">
			{#if loading}<span class="truncate">Looking for {loading}…</span>{/if}
			{#if station}
				<span class="ml-auto truncate">📻 {station.name}</span>
				<button type="button" class="font-semibold text-[var(--text-primary)] hover:underline" onclick={stop}>Stop</button>
			{/if}
		</div>
	{/if}
</div>
