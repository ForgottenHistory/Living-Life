<script lang="ts">
	import type { CasinoGame } from '$lib/game/casino';

	/** The casino's icons, drawn in the current colour: one per game, plus VIP & stats and history. */
	let { kind, class: klass = 'w-8 h-8' }: { kind: CasinoGame | 'stats' | 'history' | 'lobby'; class?: string } = $props();
</script>

<svg class={klass} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	{#if kind === 'slots'}
		<!-- A one-armed bandit -->
		<rect x="2.5" y="5" width="15" height="15" rx="2.5" />
		<path d="M5.5 9h9v6h-9z" />
		<path d="M8.5 9v6M11.5 9v6" />
		<path d="M20.5 5v8M17.5 13h3" />
		<circle cx="20.5" cy="4" r="1.5" fill="currentColor" />
	{:else if kind === 'roulette'}
		<circle cx="12" cy="12" r="9.5" />
		<circle cx="12" cy="12" r="5" />
		<circle cx="12" cy="12" r="1.6" fill="currentColor" />
		<path d="M12 2.5V7M12 17v4.5M2.5 12H7M17 12h4.5M5.3 5.3l3.2 3.2M15.5 15.5l3.2 3.2M18.7 5.3l-3.2 3.2M8.5 15.5l-3.2 3.2" />
	{:else if kind === 'blackjack'}
		<!-- Two cards fanned -->
		<rect x="3" y="5" width="10" height="14" rx="1.5" transform="rotate(-12 8 12)" />
		<rect x="10" y="4" width="10" height="14" rx="1.5" transform="rotate(10 15 11)" />
		<path d="M15.2 8.4c-1.2 1.3-2.4 2.2-1.6 3.4.6.8 1.6.4 1.6.4s1 .4 1.6-.4c.8-1.2-.4-2.1-1.6-3.4z" fill="currentColor" stroke="none" />
	{:else if kind === 'mines'}
		<!-- A bomb with a lit fuse -->
		<circle cx="10.5" cy="14" r="6.5" />
		<path d="M15 9.5l2-2" />
		<path d="M18 4.5l.6 1.4M20.6 6l-1.4.6M19.8 3l-.4 1.4" />
		<circle cx="8.3" cy="11.8" r="1.2" fill="currentColor" stroke="none" />
	{:else if kind === 'crash'}
		<!-- A rocket climbing -->
		<path d="M14.5 3.5c3 0 6 3 6 6l-7 7-6-6 7-7z" />
		<circle cx="15.5" cy="8.5" r="1.6" />
		<path d="M7.5 10.5l-3 .5-2 3 4-.5M13.5 16.5l-.5 3-3 2 .5-4" />
		<path d="M6 18l-2.5 2.5M8 19.5l-1.5 1.5M4.5 16L3 17.5" />
	{:else if kind === 'stats'}
		<!-- A crown -->
		<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5L3 8z" />
		<path d="M5 21h14" />
	{:else if kind === 'history'}
		<circle cx="12" cy="12" r="9" />
		<path d="M12 7v5l3.5 2" />
	{:else}
		<path d="M15 6l-6 6 6 6" />
	{/if}
</svg>
